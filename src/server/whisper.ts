import { randomUUID } from "node:crypto";
import { openAsBlob } from "node:fs";
import { mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";
import type { ClipWord, TranscriptSeg } from "@/db/schema";
import { FFMPEG, assertLocalInput, probeDuration, run } from "./media";
import { TMP_DIR } from "./paths";

/**
 * Speech-to-text through any OpenAI-compatible /audio/transcriptions endpoint:
 * OpenAI, Groq, or a self-hosted server (faster-whisper-server / speaches, LocalAI…).
 */
function config() {
  return {
    baseUrl: (process.env.WHISPER_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, ""),
    apiKey: process.env.WHISPER_API_KEY || (process.env.WHISPER_BASE_URL ? "" : process.env.OPENAI_API_KEY || ""),
    model: process.env.WHISPER_MODEL || "whisper-1",
    language: process.env.WHISPER_LANGUAGE || "",
  };
}

export function whisperConfigured() {
  const c = config();
  return Boolean(c.apiKey || process.env.WHISPER_BASE_URL);
}

const CHUNK_SEC = 600;

type ApiWord = { word?: string; text?: string; start: number; end: number };
type ApiSeg = { text: string; start: number; end: number };
type ApiResponse = { text?: string; words?: ApiWord[]; segments?: ApiSeg[] };

async function callWhisper(file: string): Promise<ApiResponse> {
  const c = config();
  let lastErr = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    const form = new FormData();
    form.append("file", await openAsBlob(file, { type: "audio/mpeg" }), "audio.mp3");
    form.append("model", c.model);
    form.append("response_format", "verbose_json");
    form.append("timestamp_granularities[]", "word");
    form.append("timestamp_granularities[]", "segment");
    if (c.language) form.append("language", c.language);
    try {
      const r = await fetch(`${c.baseUrl}/audio/transcriptions`, {
        method: "POST",
        headers: c.apiKey ? { authorization: `Bearer ${c.apiKey}` } : {},
        body: form,
        signal: AbortSignal.timeout(10 * 60_000),
      });
      if (r.ok) return (await r.json()) as ApiResponse;
      lastErr = `HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`;
      if (r.status < 500 && r.status !== 429) break; // bad key / bad request: retrying won't help
    } catch (e) {
      lastErr = e instanceof Error ? e.message : String(e);
    }
    await new Promise((res) => setTimeout(res, 1500 * (attempt + 1)));
  }
  throw new Error(`Whisper request failed — ${lastErr}`);
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Group timed words into caption segments: sentence ends, pauses, or length caps. */
export function segsFromWords(words: ClipWord[]): TranscriptSeg[] {
  const out: TranscriptSeg[] = [];
  let cur: ClipWord[] = [];
  const flush = () => {
    if (!cur.length) return;
    out.push({
      s: cur[0].s,
      e: cur[cur.length - 1].e,
      text: cur.map((w) => w.t).join(" "),
      w: cur.map((w) => ({ t: w.t, s: w.s, e: w.e })),
    });
    cur = [];
  };
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    cur.push(w);
    const dur = w.e - cur[0].s;
    const next = words[i + 1];
    const endsSentence = /[.!?]["')\]]?$/.test(w.t);
    if ((endsSentence && dur >= 2) || dur >= 8 || cur.length >= 16 || (next && next.s - w.e > 0.8 && dur >= 1)) flush();
  }
  flush();
  return out;
}

async function extractChunks(input: string, dir: string): Promise<string[]> {
  assertLocalInput(input);
  const r = await run(
    FFMPEG,
    [
      "-y", "-v", "error",
      "-i", input,
      "-vn", "-ac", "1", "-ar", "16000", "-c:a", "libmp3lame", "-b:a", "48k",
      "-f", "segment", "-segment_time", String(CHUNK_SEC), "-reset_timestamps", "1",
      path.join(dir, "chunk_%03d.mp3"),
    ],
    { timeoutMs: 30 * 60_000 },
  );
  if (r.code !== 0) throw new Error(`Couldn't read the audio track. ${r.stderr.split("\n").filter(Boolean).pop() ?? ""}`.trim());
  return (await readdir(dir)).filter((n) => n.endsWith(".mp3")).sort().map((n) => path.join(dir, n));
}

/** Transcribe a media file/URL into segments that carry real word timings. */
export async function transcribeMedia(
  input: string,
  onProgress?: (done: number, total: number) => void,
): Promise<{ segs: TranscriptSeg[]; duration: number }> {
  const dir = path.join(TMP_DIR, `stt-${randomUUID()}`);
  await mkdir(dir, { recursive: true });
  try {
    const chunks = await extractChunks(input, dir);
    if (!chunks.length) throw new Error("The video has no audio track to transcribe.");
    const words: ClipWord[] = [];
    const looseSegs: TranscriptSeg[] = [];
    for (const [i, file] of chunks.entries()) {
      onProgress?.(i, chunks.length);
      const off = i * CHUNK_SEC;
      const res = await callWhisper(file);
      const ws = (res.words ?? [])
        .map((w) => ({ t: (w.word ?? w.text ?? "").trim(), s: r2(w.start + off), e: r2(w.end + off) }))
        .filter((w) => w.t);
      if (ws.length) words.push(...ws);
      else for (const s of res.segments ?? []) if (s.text.trim()) looseSegs.push({ s: r2(s.start + off), e: r2(s.end + off), text: s.text.trim() });
    }
    onProgress?.(chunks.length, chunks.length);
    // keep word times strictly forward-moving across chunk joins
    let last = 0;
    for (const w of words) {
      w.s = Math.max(w.s, last);
      w.e = Math.max(w.e, w.s + 0.05);
      last = w.e;
    }
    const segs = words.length ? segsFromWords(words) : looseSegs;
    const duration = (await probeDuration(input)) || (segs.length ? segs[segs.length - 1].e + 1 : 0);
    return { segs, duration };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
