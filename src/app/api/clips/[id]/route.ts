import { eq } from "drizzle-orm";
import { db } from "@/db";
import { clips, projects, type ClipWord } from "@/db/schema";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Ctx) {
  const { id } = await params;
  const [row] = await db
    .select({ clip: clips, project: projects })
    .from(clips)
    .innerJoin(projects, eq(clips.projectId, projects.id))
    .where(eq(clips.id, id));
  if (!row) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json({ ...row.clip, project: row.project });
}

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  const b = await req.json().catch(() => ({}));
  const patch: Record<string, unknown> = { updatedAt: new Date() };
  for (const k of ["title", "start", "end", "words", "style", "edit", "hashtags", "favorite"]) {
    if (b[k] !== undefined) patch[k] = b[k];
  }
  if (patch.start !== undefined && patch.end !== undefined && Number(patch.end) - Number(patch.start) < 1) {
    return Response.json({ error: "Clip must be at least 1s long" }, { status: 400 });
  }
  const [row] = await db.update(clips).set(patch).where(eq(clips.id, id)).returning();
  return Response.json(row);
}

/** Split a clip in two at a source-time `at` */
export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const { at } = await req.json().catch(() => ({ at: 0 }));
  const [c] = await db.select().from(clips).where(eq(clips.id, id));
  if (!c) return Response.json({ error: "Not found" }, { status: 404 });
  if (!(at > c.start + 1 && at < c.end - 1)) {
    return Response.json({ error: "Move the playhead at least 1s inside the clip to split." }, { status: 400 });
  }
  const words = c.words as ClipWord[];
  const left = words.filter((w) => w.s < at);
  const right = words.filter((w) => w.s >= at);
  await db.update(clips).set({ end: at, words: left, updatedAt: new Date() }).where(eq(clips.id, id));
  const [n] = await db
    .insert(clips)
    .values({
      projectId: c.projectId,
      title: `${c.title} (Part 2)`,
      reason: c.reason,
      start: at,
      end: c.end,
      score: Math.max(30, c.score - 4),
      breakdown: c.breakdown,
      words: right,
      style: c.style,
      edit: c.edit,
      hashtags: c.hashtags,
    })
    .returning();
  return Response.json({ id: n.id });
}

export async function DELETE(_: Request, { params }: Ctx) {
  const { id } = await params;
  await db.delete(clips).where(eq(clips.id, id));
  return Response.json({ ok: true });
}
