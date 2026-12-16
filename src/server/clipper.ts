import type { ClipWord, ScoreBreakdown, TranscriptSeg } from "@/db/schema";

const STOP = new Set(
  "the a an and or but if then so of to in on at for with from by is are was were be been being it its this that these those i you he she we they me my your our their him her them as not no yes do does did have has had will would can could should just very really there here what when where which who whom how why about into out up down over under more most some any all than too also like get got going gonna want know think say said one two make made".split(" "),
);
const POWER = new Set(
  "secret mistake mistakes never stop nobody truth biggest best worst free crazy insane proven actually imagine warning lesson hack easy fast simple instantly hidden exposed dangerous wrong right million billion money rich fail failed win won winning ultimate shocking unbelievable underrated overrated need must always".split(" "),
);
const EMOTION = new Set(
  "love hate afraid fear amazing shocking crazy funny wow insane terrible incredible heart cry cried laugh laughed scared angry believe happy sad proud hurt pain dream hope guilty obsessed stunned unreal wild brutal beautiful horrible awesome epic".split(" "),
);
const INTERROG = new Set("why how what did do does are is can could would should who when where".split(" "));

export type Candidate = {
  start: number;
  end: number;
  score: number;
  breakdown: ScoreBreakdown;
  words: ClipWord[];
  reason: string;
  title: string;
  /** on-screen hook text (LLM-written); falls back to the title */
  hook?: string;
  hashtags: string[];
};

const clamp = (n: number, a = 0, b = 100) => Math.max(a, Math.min(b, n));
const clean = (w: string) => w.toLowerCase().replace(/[^a-z0-9']/g, "");

export function wordsFromSegs(segs: TranscriptSeg[]): ClipWord[] {
  const out: ClipWord[] = [];
  let last = 0;
  for (const seg of segs) {
    if (seg.w?.length) {
      // real word timings (Whisper): use as-is, just keep them monotonic
      for (const w of seg.w) {
        const s = Math.max(w.s, last);
        const e = Math.max(w.e, s + 0.05);
        out.push({ t: w.t, s: +s.toFixed(2), e: +e.toFixed(2) });
        last = e;
      }
      continue;
    }
    const toks = seg.text.split(/\s+/).filter(Boolean);
    if (!toks.length) continue;
    const total = toks.reduce((a, t) => a + t.length + 1, 0);
    // keep word times strictly monotonic even when caption cues overlap
    let t = Math.max(seg.s, last);
    const dur = Math.max(0.3, seg.e - t);
    for (const tok of toks) {
      const d = (dur * (tok.length + 1)) / total;
      out.push({ t: tok, s: +t.toFixed(2), e: +(t + d).toFixed(2) });
      t += d;
    }
    last = t;
  }
  return out;
}

export function scoreWindow(words: ClipWord[], dur: number, keywords: string[]) {
  const text = words.map((w) => w.t).join(" ");
  const toks = words.map((w) => clean(w.t));
  const first = toks.slice(0, 14);
  const firstText = words.slice(0, 14).map((w) => w.t).join(" ");

  let hook = 38;
  if (INTERROG.has(first[0]) || /\?/.test(firstText)) hook += 22;
  if (/\d/.test(firstText)) hook += 12;
  hook += Math.min(30, first.filter((t) => POWER.has(t)).length * 15);
  if (first.includes("you") || first.includes("your")) hook += 10;
  if (/!/.test(firstText)) hook += 6;
  hook = clamp(hook);

  const wps = words.length / Math.max(dur, 1);
  const pacing = clamp(100 - Math.abs(wps - 2.8) * 38);

  const q = (text.match(/\?/g) || []).length;
  const ex = (text.match(/!/g) || []).length;
  const nums = toks.filter((t) => /\d/.test(t)).length;
  const power = toks.filter((t) => POWER.has(t)).length;
  const uniq = new Set(toks.filter((t) => t && !STOP.has(t))).size / Math.max(1, toks.length);
  const per100 = 100 / Math.max(words.length, 1);
  const engagement = clamp(32 + (q * 9 + ex * 7 + nums * 5 + power * 8) * per100 * 0.9 + uniq * 40);

  const emo = toks.filter((t) => EMOTION.has(t)).length;
  const emotion = clamp(30 + emo * per100 * 14 + ex * 4);

  let bonus = 0;
  let matched = 0;
  if (keywords.length) {
    const set = new Set(toks);
    matched = keywords.filter((k) => set.has(k)).length;
    bonus = Math.min(24, matched * 8);
  }
  const base = hook * 0.34 + pacing * 0.26 + engagement * 0.26 + emotion * 0.14;
  const lastTok = words[words.length - 1]?.t ?? "";
  const closes = /[.!?]["']?$/.test(lastTok) ? 4 : 0;
  const total = Math.round(clamp(base * 0.88 + 10 + bonus + closes, 8, 99));
  return {
    total,
    matched,
    wps,
    breakdown: {
      hook: Math.round(hook),
      pacing: Math.round(pacing),
      engagement: Math.round(engagement),
      emotion: Math.round(emotion),
    } satisfies ScoreBreakdown,
  };
}

function titleCase(s: string) {
  return s.replace(/\w\S*/g, (w, i) =>
    i > 0 && /^(a|an|the|and|or|of|to|in|on|for|is|it)$/i.test(w) ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase(),
  );
}

export function makeTitle(words: ClipWord[]): string {
  const text = words.map((w) => w.t).join(" ");
  const sentences = (text.match(/[^.!?]+[.!?]*/g) ?? [text]).map((x) => x.trim()).filter((x) => x.split(/\s+/).length >= 4);
  let best = "";
  let bestScore = -1;
  for (const [i, sen] of sentences.entries()) {
    const toks = sen.toLowerCase().split(/\s+/).map(clean);
    const n = toks.length;
    let sc = 0;
    if (/\?/.test(sen)) sc += 3;
    if (/\d/.test(sen)) sc += 2;
    sc += toks.filter((t) => POWER.has(t) || EMOTION.has(t)).length * 2;
    if (n >= 5 && n <= 12) sc += 3;
    if (/^[A-Z]/.test(sen)) sc += 2;
    if (i === 0) sc += 1;
    if (sc > bestScore) {
      bestScore = sc;
      best = sen;
    }
  }
  let toks = (best || words.slice(0, 8).map((w) => w.t).join(" ")).replace(/[.!?,;:]+$/, "").split(/\s+/);
  if (toks.length > 9) toks = toks.slice(0, 9);
  while (toks.length > 3 && /^(a|an|the|and|or|of|to|is|if|in|on|for|with|that|but|so|as|at|by|it|was|are)$/i.test(toks[toks.length - 1].replace(/[^a-z]/gi, ""))) toks.pop();
  while (toks.length > 3 && /^(and|but|so|or|um|uh|like)$/i.test(toks[0].replace(/[^a-z]/gi, ""))) toks.shift();
  return titleCase(toks.join(" ")) || "Untitled clip";
}

export function keywordsOf(words: ClipWord[], n = 5): string[] {
  const freq = new Map<string, number>();
  for (const w of words) {
    const c = clean(w.t);
    if (c.length < 4 || STOP.has(c) || /^\d+$/.test(c)) continue;
    freq.set(c, (freq.get(c) ?? 0) + 1);
  }
  return [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
}

function explain(b: ScoreBreakdown, wps: number, matched: number, prompt: string) {
  const bits: string[] = [];
  if (matched && prompt) bits.push(`Matches your prompt “${prompt.slice(0, 40)}”`);
  if (b.hook >= 70) bits.push("Opens with a strong hook");
  else if (b.hook >= 55) bits.push("Decent opening line");
  if (b.pacing >= 75) bits.push(`Punchy pacing (${wps.toFixed(1)} words/sec)`);
  if (b.engagement >= 65) bits.push("High-engagement language");
  if (b.emotion >= 55) bits.push("Emotional peak");
  if (!bits.length) bits.push("Self-contained moment with a clear start and end");
  return bits.join(" · ");
}

export function detectClips(
  segs: TranscriptSeg[],
  opts: { minLen: number; maxLen: number; count: number; prompt: string },
): Candidate[] {
  const all = wordsFromSegs(segs);
  if (all.length < 6) return [];
  const keywords = opts.prompt
    .toLowerCase()
    .split(/[^a-z0-9']+/)
    .filter((w) => w.length > 2 && !STOP.has(w));

  // Units: merge raw segments into ≥1.8s phrases
  type Unit = { s: number; e: number; words: ClipWord[]; sentStart?: boolean };
  const units: Unit[] = [];
  let cur: Unit | null = null;
  let prevEnded = true;
  for (const seg of segs) {
    const ws = all.filter((w) => w.s >= seg.s - 0.01 && w.s < seg.e);
    if (!ws.length) continue;
    if (!cur) cur = { s: seg.s, e: seg.e, words: [...ws], sentStart: prevEnded };
    else {
      cur.e = seg.e;
      cur.words.push(...ws);
    }
    const ends = /[.!?]["']?$/.test(seg.text);
    if (cur.e - cur.s >= 1.8 && (ends || cur.e - cur.s >= 4)) {
      units.push(cur);
      prevEnded = ends;
      cur = null;
    }
  }
  if (cur) units.push(cur);
  if (!units.length) return [];

  const totalDur = units[units.length - 1].e - units[0].s;
  const minLen = Math.min(opts.minLen, Math.max(8, totalDur * 0.7));
  const maxLen = Math.max(minLen + 4, Math.min(opts.maxLen, Math.max(totalDur, minLen + 4)));
  const target = (minLen + maxLen) / 2;

  const cands: Candidate[] = [];
  for (let i = 0; i < units.length; i++) {
    const ends = new Set<number>();
    for (let j = i; j < units.length; j++) {
      const d = units[j].e - units[i].s;
      if (d > maxLen + 0.5) break;
      if (d >= minLen) ends.add(j);
      if (d >= target) {
        ends.add(j);
        break;
      }
    }
    for (const j of ends) {
      const s = units[i].s;
      const e = units[j].e;
      const ws = all.filter((w) => w.s >= s - 0.01 && w.e <= e + 0.05);
      if (ws.length < 5) continue;
      const sc = scoreWindow(ws, e - s, keywords);
      cands.push({
        start: Math.max(0, +(s - 0.2).toFixed(2)),
        end: +(e + 0.3).toFixed(2),
        score: Math.min(99, sc.total + (units[i].sentStart ? 3 : 0)),
        breakdown: sc.breakdown,
        words: ws.map((w) => ({ ...w })),
        reason: explain(sc.breakdown, sc.wps, sc.matched, opts.prompt),
        title: makeTitle(ws),
        hashtags: keywordsOf(ws, 4).map((k) => `#${k}`),
      });
    }
  }

  cands.sort((a, b) => b.score - a.score);
  const picked: Candidate[] = [];
  for (const c of cands) {
    const overlap = picked.some((p) => Math.min(p.end, c.end) - Math.max(p.start, c.start) > 0.15 * (c.end - c.start));
    if (!overlap) picked.push(c);
    if (picked.length >= opts.count) break;
  }
  return picked.sort((a, b) => b.score - a.score);
}

/** Fallback when no transcript exists: evenly spaced windows with placeholder words from the title */
export function estimatedClips(title: string, duration: number, opts: { minLen: number; maxLen: number; count: number }): Candidate[] {
  const len = Math.min(duration, Math.round((opts.minLen + opts.maxLen) / 2));
  const n = Math.max(1, Math.min(opts.count, Math.floor(duration / (len + 5)) || 1));
  const out: Candidate[] = [];
  for (let i = 0; i < n; i++) {
    const start = Math.round(((i + 0.5) / n) * Math.max(0, duration - len));
    const text = title.split(/\s+/).slice(0, 6);
    const words: ClipWord[] = text.map((t, k) => ({ t, s: start + 0.5 + k * 0.5, e: start + 0.95 + k * 0.5 }));
    const b: ScoreBreakdown = { hook: 55 + ((i * 7) % 15), pacing: 60, engagement: 52, emotion: 45 };
    out.push({
      start,
      end: Math.min(duration, start + len),
      score: Math.max(40, 66 - i * 3),
      breakdown: b,
      words,
      reason: "No spoken captions were available, so this is an evenly spaced cut. Edit the captions in the Transcript tab.",
      title: `${title.slice(0, 40)} — Part ${i + 1}`,
      hashtags: [],
    });
  }
  return out;
}
