import { limit } from "@/server/ratelimit";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { clips, projects } from "@/db/schema";
import { enqueue } from "@/server/jobs";
import { uploadedPath } from "@/server/media";
import { autoCenterClip } from "@/server/reframe";

export const dynamic = "force-dynamic";

/** Re-centre the clip on its subject. Quick for uploads (done inline); links need a download, so that goes to the worker. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  { const l = await limit(req, "autocenter", 60, 3600); if (l) return l; }
  const { id } = await params;
  const [row] = await db.select({ p: projects }).from(clips).innerJoin(projects, eq(clips.projectId, projects.id)).where(eq(clips.id, id));
  if (!row) return Response.json({ error: "Clip not found" }, { status: 404 });
  try {
    if (uploadedPath(row.p.sourceUrl)) {
      const r = await autoCenterClip(id);
      return Response.json({ done: true, ...r });
    }
    await enqueue("autocenter", { clipId: id }, { key: `${id}-${Date.now()}` });
    return Response.json({ done: false, queued: true });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Couldn't analyse the video" }, { status: 422 });
  }
}
