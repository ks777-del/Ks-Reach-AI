import { spawn } from "node:child_process";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { clips, projects } from "@/db/schema";
import { frameGeometry } from "@/lib/captions";
import { FFMPEG, assertLocalInput, canObtainVideo, probeAspect, uploadedPath, videoInput } from "./media";

import { COLS, ROWS, bestWindow, panForFocus } from "./reframe-math";

export { bestWindow, panForFocus };

/** Grayscale thumbnails of [start, start+dur) at ~4 fps, straight from ffmpeg. */
function sampleFrames(input: string, start: number, dur: number): Promise<Buffer[]> {
  assertLocalInput(input);
  return new Promise((resolve, reject) => {
    const child = spawn(
      FFMPEG,
      ["-v", "error", "-ss", start.toFixed(2), "-t", dur.toFixed(2), "-i", input, "-an", "-vf", `fps=4,scale=${COLS}:${ROWS}:flags=area,format=gray`, "-f", "rawvideo", "-pix_fmt", "gray", "-"],
      { stdio: ["ignore", "pipe", "ignore"] },
    );
    const chunks: Buffer[] = [];
    child.stdout.on("data", (d: Buffer) => chunks.push(d));
    child.on("error", reject);
    child.on("close", () => {
      const all = Buffer.concat(chunks);
      const n = Math.floor(all.length / (COLS * ROWS));
      resolve(Array.from({ length: n }, (_, i) => all.subarray(i * COLS * ROWS, (i + 1) * COLS * ROWS)));
    });
  });
}

/** Links (YouTube, TikTok…) must be downloaded first; do that automatically only when asked to. */
export async function shouldAutoCenter(p: { kind: string; sourceUrl: string; videoRef: string }) {
  if (process.env.AUTOCENTER === "0") return false;
  if (uploadedPath(p.sourceUrl) || (p.kind === "file" && /^https?:\/\//i.test(p.sourceUrl))) return true;
  return process.env.AUTOCENTER_DOWNLOAD === "1" && (await canObtainVideo(p));
}

export type CenterResult = { panX: number; confidence: number; changed: boolean };

/** Analyse one clip's footage and store the pan that puts the subject in the middle of the frame. */
export async function autoCenterClip(clipId: string): Promise<CenterResult | null> {
  const [row] = await db.select({ c: clips, p: projects }).from(clips).innerJoin(projects, eq(clips.projectId, projects.id)).where(eq(clips.id, clipId));
  if (!row) return null;
  const input = await videoInput({ kind: row.p.kind, sourceUrl: row.p.sourceUrl, videoRef: row.p.videoRef });

  let aspect = row.p.videoAspect;
  const probed = await probeAspect(input);
  if (probed && Math.abs(probed - aspect) > 0.01) {
    aspect = probed;
    await db.update(projects).set({ videoAspect: probed }).where(eq(projects.id, row.p.id));
  }

  const edit = row.c.edit;
  const g = frameGeometry({ aspect: edit.aspect, background: edit.background, zoom: 1 }, aspect);
  const frames = await sampleFrames(input, row.c.start, Math.min(45, Math.max(2, row.c.end - row.c.start)));
  const { fx, confidence } = bestWindow(frames, 1 / g.m);
  const panX = confidence >= 1.3 ? panForFocus(fx, aspect, edit.aspect, edit.background) : 0;

  const changed = panX !== edit.panX;
  await db.update(clips).set({ edit: { ...edit, panX }, updatedAt: new Date() }).where(eq(clips.id, clipId));
  return { panX, confidence, changed };
}
