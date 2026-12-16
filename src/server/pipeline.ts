import { eq } from "drizzle-orm";
import { open, stat } from "node:fs/promises";
import { db } from "@/db";
import { clips, projects, type TranscriptSeg } from "@/db/schema";
import { DEFAULT_EDIT, PRESETS } from "@/lib/captions";
import { detectClips, estimatedClips, wordsFromSegs, type Candidate } from "./clipper";
import { llmConfigured } from "./llm";
import { enqueue } from "./jobs";
import { probeAspect, probeDuration, transcriptionInput, uploadedPath } from "./media";
import { UPLOAD_DIR } from "./paths";
import { overlaps, rankWithLLM } from "./rank";
import { shouldAutoCenter } from "./reframe";
import { resolveSource } from "./source";
import { transcribeMedia, whisperConfigured } from "./whisper";

export { UPLOAD_DIR };

async function setStage(id: string, stage: string, progress: number) {
  await db.update(projects).set({ status: "processing", stage, progress }).where(eq(projects.id, id));
}

export const LENGTHS: Record<string, [number, number]> = {
  "15-30": [15, 30],
  "30-60": [30, 60],
  "60-90": [60, 90],
};

/** Read MP4/MOV duration from the mvhd atom (no ffmpeg needed) */
async function mp4Duration(file: string): Promise<number> {
  try {
    const st = await stat(file);
    const fh = await open(file, "r");
    const probe = async (pos: number, len: number) => {
      const buf = Buffer.alloc(len);
      const { bytesRead } = await fh.read(buf, 0, len, Math.max(0, pos));
      return buf.subarray(0, bytesRead);
    };
    const chunks = [await probe(0, 2_000_000), await probe(st.size - 2_000_000, 2_000_000)];
    await fh.close();
    for (const b of chunks) {
      const i = b.indexOf("mvhd");
      if (i < 0) continue;
      const v = b[i + 4];
      if (v === 1) {
        const ts = b.readUInt32BE(i + 4 + 4 + 16);
        const d = Number(b.readBigUInt64BE(i + 4 + 4 + 20));
        if (ts) return d / ts;
      } else {
        const ts = b.readUInt32BE(i + 4 + 4 + 8);
        const d = b.readUInt32BE(i + 4 + 4 + 12);
        if (ts) return d / ts;
      }
    }
  } catch {
    /* ignore */
  }
  return 0;
}

async function insertClips(projectId: string, cands: Candidate[]) {
  const style = PRESETS[0].style;
  if (!cands.length) return [] as string[];
  const rows = await db.insert(clips).values(
    cands.map((c, i) => ({
      projectId,
      title: c.title,
      reason: c.reason,
      start: c.start,
      end: c.end,
      score: c.score,
      breakdown: c.breakdown,
      words: c.words,
      hashtags: c.hashtags,
      // rotate the first few presets so every clip in a batch looks distinct
      style: PRESETS[i % 4 === 0 ? 0 : i % 4 === 1 ? 2 : i % 4 === 2 ? 1 : 15].style ?? style,
      edit: {
        ...DEFAULT_EDIT,
        hookText: c.hook ?? c.title,
        presetId: PRESETS[i % 4 === 0 ? 0 : i % 4 === 1 ? 2 : i % 4 === 2 ? 1 : 15].id,
      },
    })),
  ).returning({ id: clips.id });
  return rows.map((r) => r.id);
}

export async function generateClipsFor(projectId: string, prompt: string) {
  const [p] = await db.select().from(projects).where(eq(projects.id, projectId));
  if (!p) return;
  const [minLen, maxLen] = LENGTHS[p.clipLength] ?? LENGTHS["30-60"];
  const segs = p.transcript as TranscriptSeg[];
  let cands: Candidate[] = [];
  if (segs.length > 3) {
    const all = wordsFromSegs(segs);
    // 1) the LLM picks, scores and titles the moments (when configured)
    if (llmConfigured() && all.length >= 20) {
      try {
        cands = await rankWithLLM(segs, all, { minLen, maxLen, count: p.clipCount, prompt, title: p.title });
      } catch (e) {
        console.warn("[clips] LLM ranking failed, using heuristics:", e instanceof Error ? e.message : e);
      }
    }
    // 2) heuristics fill any gap (or do everything when there's no LLM)
    if (cands.length < p.clipCount) {
      const extra = detectClips(segs, { minLen, maxLen, count: p.clipCount * 2, prompt });
      for (const c of extra) {
        if (cands.length >= p.clipCount) break;
        if (!cands.some((x) => overlaps(x, c))) cands.push(c);
      }
      cands.sort((a, b) => b.score - a.score);
    }
  }
  if (!cands.length) cands = estimatedClips(p.title, p.durationSec || 60, { minLen, maxLen, count: Math.min(p.clipCount, 3) });
  const ids = await insertClips(projectId, cands);
  // quietly re-frame each clip on its subject; failures just leave the clip centred
  if (ids.length && (await shouldAutoCenter(p).catch(() => false))) {
    for (const clipId of ids) await enqueue("autocenter", { clipId }, { key: clipId }).catch(() => {});
  }
}

export async function processProject(id: string) {
  try {
    const [p] = await db.select().from(projects).where(eq(projects.id, id));
    if (!p) return;
    await setStage(id, "Fetching your video", 8);
    const src = await resolveSource(p.sourceUrl);
    let duration = src.durationSec;
    let segs = src.transcript;
    let tsrc: string = src.transcriptSource;

    if (src.kind === "file") {
      const local = uploadedPath(p.sourceUrl);
      const probe = local ? await probeDuration(local) : 0;
      duration = probe || (local ? await mp4Duration(local) : 0) || 60;
      if (local) {
        const a = await probeAspect(local);
        if (a) await db.update(projects).set({ videoAspect: a }).where(eq(projects.id, id));
      }
    }

    // Real speech-to-text whenever we have no caption track to trust
    if (tsrc !== "captions" && whisperConfigured()) {
      await setStage(id, "Transcribing every word", 22);
      try {
        const input = await transcriptionInput({ kind: src.kind, sourceUrl: p.sourceUrl, videoRef: src.videoRef });
        if (input) {
          let lastPct = 0;
          const r = await transcribeMedia(input, (done, total) => {
            const pct = 22 + Math.round((done / total) * 34);
            if (pct !== lastPct) {
              lastPct = pct;
              void setStage(id, total > 1 ? `Transcribing every word (${Math.min(done + 1, total)}/${total})` : "Transcribing every word", pct);
            }
          });
          if (r.segs.length > 3) {
            segs = r.segs;
            tsrc = "whisper";
            duration = Math.max(duration, r.duration);
          }
        } else if (src.kind === "file") {
          throw new Error("Couldn't open the uploaded file for transcription.");
        }
      } catch (e) {
        // an upload has no other text source, so fail loudly instead of faking captions
        if (src.kind === "file") throw new Error(e instanceof Error ? e.message : "Transcription failed");
        console.warn("[whisper] skipped:", e instanceof Error ? e.message : e);
      }
    }

    await db
      .update(projects)
      .set({
        platform: src.platform,
        kind: src.kind,
        videoRef: src.videoRef,
        title: src.title || p.title,
        author: src.author,
        thumbnail: src.thumbnail,
        durationSec: duration,
        transcript: segs,
        transcriptSource: tsrc,
      })
      .where(eq(projects.id, id));

    await setStage(id, llmConfigured() ? "Picking the best moments with AI" : "Hunting for viral moments", 62);
    await db.delete(clips).where(eq(clips.projectId, id));
    await generateClipsFor(id, p.prompt);
    await setStage(id, "Styling subtitles", 94);
    await db.update(projects).set({ status: "ready", stage: "Ready", progress: 100 }).where(eq(projects.id, id));
  } catch (e) {
    await db
      .update(projects)
      .set({ status: "failed", stage: "Failed", error: e instanceof Error ? e.message : "Something went wrong" })
      .where(eq(projects.id, id));
  }
}

export async function regenerate(id: string, prompt: string) {
  await db.update(projects).set({ status: "processing", stage: "Re-scanning with your prompt", progress: 40, prompt }).where(eq(projects.id, id));
  try {
    await db.delete(clips).where(eq(clips.projectId, id));
    await generateClipsFor(id, prompt);
    await db.update(projects).set({ status: "ready", stage: "Ready", progress: 100 }).where(eq(projects.id, id));
  } catch (e) {
    await db
      .update(projects)
      .set({ status: "failed", stage: "Failed", error: e instanceof Error ? e.message : "Failed" })
      .where(eq(projects.id, id));
  }
}
