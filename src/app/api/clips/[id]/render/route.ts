import { limit } from "@/server/ratelimit";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { clips, projects, renders, type RenderSpec } from "@/db/schema";
import { enqueue, workerCount } from "@/server/jobs";
import { canObtainVideo } from "@/server/media";
import { specOf, stable } from "@/server/render/job";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Latest render for this clip (or null). */
export async function GET(_: Request, { params }: Ctx) {
  const { id } = await params;
  const [r] = await db.select().from(renders).where(eq(renders.clipId, id)).orderBy(desc(renders.createdAt)).limit(1);
  return Response.json({ render: r ? { ...r, spec: undefined } : null, workers: r && r.status === "queued" ? await workerCount() : undefined });
}

/** Queue an MP4 export of the clip exactly as it looks in the editor right now. */
export async function POST(req: Request, { params }: Ctx) {
  { const l = await limit(req, "render", 30, 3600); if (l) return l; }
  const { id } = await params;
  const [row] = await db
    .select({ clip: clips, project: projects })
    .from(clips)
    .innerJoin(projects, eq(clips.projectId, projects.id))
    .where(eq(clips.id, id));
  if (!row) return Response.json({ error: "Clip not found" }, { status: 404 });

  const { clip, project } = row;
  if (!(await canObtainVideo(project))) {
    return Response.json(
      { error: "MP4 export needs the video file. Upload the video, or install yt-dlp on the server so links can be downloaded." },
      { status: 422 },
    );
  }

  const spec: RenderSpec = specOf(clip);

  // don't queue the same export twice
  const active = await db
    .select()
    .from(renders)
    .where(and(eq(renders.clipId, id), inArray(renders.status, ["queued", "rendering"])));
  const dupe = active.find((r) => stable(r.spec) === stable(spec));
  if (dupe) return Response.json({ id: dupe.id, workers: await workerCount() });

  const [r] = await db.insert(renders).values({ clipId: id, spec }).returning();
  try {
    await enqueue("render", { renderId: r.id }, { key: r.id });
  } catch (e) {
    await db.update(renders).set({ status: "failed", stage: "Failed", error: e instanceof Error ? e.message : "Queue unavailable" }).where(eq(renders.id, r.id));
    return Response.json({ error: e instanceof Error ? e.message : "Queue unavailable" }, { status: 503 });
  }
  return Response.json({ id: r.id, workers: await workerCount() });
}
