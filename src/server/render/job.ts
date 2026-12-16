import { and, eq, isNotNull, lt } from "drizzle-orm";
import { rm } from "node:fs/promises";
import path from "node:path";
import { db } from "@/db";
import { clips, projects, renders, type RenderSpec } from "@/db/schema";
import { videoInput } from "../media";
import { RENDER_DIR } from "../paths";
import { renderClip } from "./render";

export const renderFile = (id: string) => path.join(RENDER_DIR, `${id}.mp4`);

async function patch(id: string, v: Partial<typeof renders.$inferInsert>) {
  await db.update(renders).set(v).where(eq(renders.id, id));
}

/** Stable JSON so two specs compare equal regardless of key order (Postgres jsonb reorders keys). */
export const stable = (v: unknown): string =>
  JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));

export const specOf = (c: { title: string; start: number; end: number; words: RenderSpec["words"]; style: RenderSpec["style"]; edit: RenderSpec["edit"] }): RenderSpec => ({
  title: c.title, start: c.start, end: c.end, words: c.words, style: c.style, edit: c.edit,
});

/** Worker-side: render one queued row to an MP4 and record the outcome. */
export async function processRender(renderId: string) {
  const [row] = await db
    .select({ r: renders, p: projects })
    .from(renders)
    .innerJoin(clips, eq(renders.clipId, clips.id))
    .innerJoin(projects, eq(clips.projectId, projects.id))
    .where(eq(renders.id, renderId));
  if (!row) return; // clip or render was deleted while queued

  try {
    await patch(renderId, { status: "rendering", stage: "Preparing video", progress: 1, error: "" });
    const input = await videoInput({ kind: row.p.kind, sourceUrl: row.p.sourceUrl, videoRef: row.p.videoRef });

    await patch(renderId, { stage: "Rendering", progress: 2 });
    let lastPct = 0;
    let lastAt = 0;
    const out = await renderClip({
      spec: row.r.spec,
      input,
      output: renderFile(renderId),
      onProgress: (pct) => {
        const now = Date.now();
        if (pct === lastPct || (now - lastAt < 800 && pct < 99)) return;
        lastPct = pct;
        lastAt = now;
        void patch(renderId, { progress: Math.max(2, pct) }).catch(() => {});
      },
    });
    await patch(renderId, { status: "done", stage: "Ready", progress: 100, sizeBytes: out.sizeBytes, finishedAt: new Date() });
  } catch (e) {
    await patch(renderId, {
      status: "failed",
      stage: "Failed",
      error: (e instanceof Error ? e.message : "Render failed").slice(0, 500),
      finishedAt: new Date(),
    });
    throw e;
  }
}

/** Delete finished renders older than the retention window so disks don't fill up. */
export async function pruneOldRenders(hours = Number(process.env.RENDER_RETENTION_HOURS || 72)) {
  const cutoff = new Date(Date.now() - hours * 3600_000);
  const old = await db
    .select({ id: renders.id })
    .from(renders)
    .where(and(isNotNull(renders.finishedAt), lt(renders.finishedAt, cutoff)));
  for (const o of old) {
    await rm(renderFile(o.id), { force: true }).catch(() => {});
    await db.delete(renders).where(eq(renders.id, o.id));
  }
  return old.length;
}
