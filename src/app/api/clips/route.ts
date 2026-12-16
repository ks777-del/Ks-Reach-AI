import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { clips, projects } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function GET() {
  const rows = await db
    .select({
      clip: clips,
      p: {
        id: projects.id,
        kind: projects.kind,
        videoRef: projects.videoRef,
        thumbnail: projects.thumbnail,
        platform: projects.platform,
        title: projects.title,
      },
    })
    .from(clips)
    .innerJoin(projects, eq(clips.projectId, projects.id))
    .orderBy(desc(clips.createdAt))
    .limit(200);
  return Response.json(rows.map((r) => ({ ...r.clip, project: r.p })));
}
