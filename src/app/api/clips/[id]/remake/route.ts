import { eq } from "drizzle-orm";
import { db } from "@/db";
import { clips, projects } from "@/db/schema";

export const dynamic = "force-dynamic";

/** Caption sizes are a % of frame width, and a 16:9 frame is 1.78× wider than 9:16 per pixel of height. Scale so text keeps the same on-screen height. */
const SIZE_K = 1080 / 1920;

/** Make a 16:9 copy of a clip (or of every clip in a project). Originals are left untouched. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { project?: boolean };
  const rows = await db
    .select({ c: clips, p: projects })
    .from(clips)
    .innerJoin(projects, eq(clips.projectId, projects.id))
    .where(body.project ? eq(clips.projectId, id) : eq(clips.id, id));
  const todo = rows.filter((r) => r.c.edit.aspect !== "16:9" && !(body.project && r.c.title.endsWith(" (16:9)")));
  if (!todo.length) return Response.json({ error: rows.length ? "Already 16:9" : "Not found" }, { status: rows.length ? 400 : 404 });

  const made: string[] = [];
  for (const { c, p } of todo) {
    const portraitSource = (p.videoAspect ?? 16 / 9) < 1;
    const [n] = await db
      .insert(clips)
      .values({
        projectId: c.projectId,
        title: `${c.title} (16:9)`,
        reason: c.reason,
        start: c.start,
        end: c.end,
        score: c.score,
        breakdown: c.breakdown,
        words: c.words,
        hashtags: c.hashtags,
        style: { ...c.style, size: Math.max(2.5, +(c.style.size * SIZE_K).toFixed(2)) },
        edit: { ...c.edit, aspect: "16:9", zoom: 1, panX: 0, background: "none", fit: portraitSource ? "blur" : "cover" },
      })
      .returning({ id: clips.id });
    made.push(n.id);
  }
  return Response.json({ ids: made, id: made[0] });
}
