import type { ClipWord, ScoreBreakdown, TranscriptSeg } from "@/db/schema";
import { scoreWindow, type Candidate } from "./clipper";
import { llmJSON } from "./llm";

type Opts = { minLen: number; maxLen: number; count: number; prompt: string; title: string };

type LlmClip = {
  start?: number;
  end?: number;
  title?: string;
  hook?: string;
  reason?: string;
  score?: number;
  breakdown?: Partial<ScoreBreakdown>;
  hashtags?: string[];
};

const MAX_CHARS_PER_CALL = 45_000; // ≈ 11k tokens of transcript per request
const clamp = (n: number, a = 0, b = 100) => Math.max(a, Math.min(b, n));
const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);

const SYSTEM = `You are a senior short-form video editor who picks the moments that go viral on TikTok, Reels and YouTube Shorts.
You read a timestamped transcript and choose self-contained clips: each one starts at the beginning of a thought, delivers a payoff, and ends cleanly.
Be honest and calibrated: scores above 90 are rare, most good clips land between 60 and 85. Titles and hooks must be true to what is actually said — never invent claims.
Reply with a single JSON object and nothing else.`;

function lines(segs: TranscriptSeg[]) {
  // merge tiny segments so each line is ~a sentence
  const out: { s: number; e: number; text: string }[] = [];
  for (const seg of segs) {
    const last = out[out.length - 1];
    if (last && last.e - last.s < 4 && !/[.!?]["']?$/.test(last.text)) {
      last.e = seg.e;
      last.text += " " + seg.text;
    } else out.push({ s: seg.s, e: seg.e, text: seg.text });
  }
  return out;
}

function chunkLines(ls: ReturnType<typeof lines>) {
  const chunks: (typeof ls)[] = [];
  let cur: typeof ls = [];
  let size = 0;
  for (const l of ls) {
    const len = l.text.length + 18;
    if (size + len > MAX_CHARS_PER_CALL && cur.length) {
      chunks.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(l);
    size += len;
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}

function userPrompt(chunk: ReturnType<typeof lines>, o: Opts, want: number) {
  const body = chunk.map((l) => `[${l.s.toFixed(1)}-${l.e.toFixed(1)}] ${l.text}`).join("\n");
  return `Video title: ${o.title || "(unknown)"}
${o.prompt ? `Creator's goal for the clips: ${o.prompt}\n` : ""}
Pick the ${want} best clips from the transcript below.
Rules:
- Each clip must be between ${o.minLen} and ${o.maxLen} seconds long.
- "start" must equal the start time of one transcript line, and "end" the end time of a later (or the same) line. Copy the numbers exactly.
- Clips must not overlap each other.
- "title": max 9 words, plain text, no emojis, no hashtags, in the transcript's language.
- "hook": the on-screen opening text, max 12 words, makes viewers stay.
- "reason": one sentence on why this moment works.
- "score": 0-100 overall viral potential; "breakdown": integers 0-100 for hook, pacing, engagement, emotion.
- "hashtags": 3 to 5, each starting with #.

JSON shape:
{"clips":[{"start":0.0,"end":0.0,"title":"","hook":"","reason":"","score":0,"breakdown":{"hook":0,"pacing":0,"engagement":0,"emotion":0},"hashtags":["#"]}]}

Transcript lines as [start-end] text:
${body}`;
}

/** Snap model timestamps to real word boundaries and validate length. */
function toCandidate(c: LlmClip, all: ClipWord[], o: Opts): Candidate | null {
  let s = num(c.start, NaN);
  let e = num(c.end, NaN);
  if (!Number.isFinite(s) || !Number.isFinite(e) || !all.length) return null;
  if (e < s) [s, e] = [e, s];
  const first = all.reduce((b, w) => (Math.abs(w.s - s) < Math.abs(b.s - s) ? w : b), all[0]);
  s = first.s;
  const sIdx = all.indexOf(first);
  // end on the word whose end time is nearest to the requested end, but never before the start
  let eIdx = sIdx;
  for (let i = sIdx; i < all.length; i++) if (Math.abs(all[i].e - e) < Math.abs(all[eIdx].e - e)) eIdx = i;
  // enforce max length by walking back to the last sentence end that fits
  while (eIdx > sIdx && all[eIdx].e - s > o.maxLen * 1.1) {
    let j = eIdx - 1;
    while (j > sIdx && !/[.!?]["')\]]?$/.test(all[j].t) && all[eIdx].e - s > o.maxLen * 1.1) j--;
    eIdx = j;
  }
  e = all[eIdx].e;
  if (e - s < o.minLen * 0.6) return null;
  const ws = all.slice(sIdx, eIdx + 1).map((w) => ({ ...w }));
  if (ws.length < 5) return null;

  const h = scoreWindow(ws, e - s, []);
  const b = c.breakdown ?? {};
  const breakdown: ScoreBreakdown = {
    hook: Math.round(clamp(num(b.hook, h.breakdown.hook))),
    pacing: Math.round(clamp(num(b.pacing, h.breakdown.pacing))),
    engagement: Math.round(clamp(num(b.engagement, h.breakdown.engagement))),
    emotion: Math.round(clamp(num(b.emotion, h.breakdown.emotion))),
  };
  const score = Math.round(clamp(num(c.score, h.total), 8, 99));
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
  const tags = (Array.isArray(c.hashtags) ? c.hashtags : [])
    .map((t) => "#" + String(t).replace(/[^\p{L}\p{N}_]/gu, ""))
    .filter((t) => t.length > 1)
    .slice(0, 5);
  return {
    start: Math.max(0, +(s - 0.2).toFixed(2)),
    end: +(e + 0.3).toFixed(2),
    score,
    breakdown,
    words: ws,
    title: str(c.title, 90) || "Untitled clip",
    hook: str(c.hook, 110) || undefined,
    reason: str(c.reason, 240) || "Picked by the AI editor",
    hashtags: [...new Set(tags)],
  };
}

export const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) =>
  Math.min(a.end, b.end) - Math.max(a.start, b.start) > 0.15 * (b.end - b.start);

/** Ask the LLM to pick, score and title the best clips. Throws if the model is unreachable or returns nothing usable. */
export async function rankWithLLM(segs: TranscriptSeg[], all: ClipWord[], o: Opts): Promise<Candidate[]> {
  const chunks = chunkLines(lines(segs));
  const want = Math.max(2, Math.ceil((o.count * 1.6) / chunks.length));
  const results = await Promise.all(
    chunks.map(async (chunk) => {
      const j = await llmJSON<{ clips?: LlmClip[] }>(SYSTEM, userPrompt(chunk, o, want));
      return Array.isArray(j.clips) ? j.clips : [];
    }),
  );
  const cands = results
    .flat()
    .map((c) => toCandidate(c, all, o))
    .filter((c): c is Candidate => !!c)
    .sort((a, b) => b.score - a.score);
  const picked: Candidate[] = [];
  for (const c of cands) {
    if (!picked.some((p) => overlaps(p, c))) picked.push(c);
    if (picked.length >= o.count) break;
  }
  if (!picked.length) throw new Error("The model returned no usable clips.");
  return picked;
}
