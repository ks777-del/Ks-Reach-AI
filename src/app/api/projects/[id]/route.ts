import { limit } from "@/server/ratelimit";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { clips, projects } from "@/db/schema";
import { enqueue } from "@/server/jobs";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Ctx) {
  const { id } = await params;
  const [p] = await db.select().from(projects).where(eq(projects.id, id));
  if (!p) return Response.json({ error: "Not found" }, { status: 404 });
  const cl = await db.select().from(clips).where(eq(clips.projectId, id)).orderBy(asc(clips.start));
  return Response.json({ project: { ...p, transcript: undefined }, clips: cl });
}

export async function POST(req: Request, { params }: Ctx) {
  { const l = await limit(req, "regenerate", 30, 3600); if (l) return l; }
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const prompt = String(body.prompt ?? "").slice(0, 300);
  await db.update(projects).set({ status: "processing", stage: "Queued", progress: 5, prompt, error: "" }).where(eq(projects.id, id));
  try {
    await enqueue("regenerate", { projectId: id, prompt }, { key: `${id}-${Date.now()}` });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Queue unavailable";
    await db.update(projects).set({ status: "failed", stage: "Failed", error: msg }).where(eq(projects.id, id));
    return Response.json({ error: msg }, { status: 503 });
  }
  return Response.json({ ok: true });
}

export async function DELETE(_: Request, { params }: Ctx) {
  const { id } = await params;
  await db.delete(projects).where(eq(projects.id, id));
  return Response.json({ ok: true });
}
