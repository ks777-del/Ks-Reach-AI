import { eq } from "drizzle-orm";
import { db } from "@/db";
import { scheduledPosts } from "@/db/schema";
import { retryPost, runDuePosts } from "@/server/social/publish";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  const b = await req.json().catch(() => ({}));
  if (b.action === "retry") {
    await retryPost(id);
    await runDuePosts();
    return Response.json({ ok: true });
  }
  if (b.action === "cancel") {
    await db.update(scheduledPosts).set({ status: "cancelled" }).where(eq(scheduledPosts.id, id));
    return Response.json({ ok: true });
  }
  const patch: Record<string, unknown> = {};
  if (b.caption !== undefined) patch.caption = String(b.caption).slice(0, 2200);
  if (b.scheduledAt) {
    const d = new Date(b.scheduledAt);
    if (Number.isNaN(d.getTime())) return Response.json({ error: "Invalid date" }, { status: 400 });
    patch.scheduledAt = d;
    patch.status = "scheduled";
  }
  await db.update(scheduledPosts).set(patch).where(eq(scheduledPosts.id, id));
  await runDuePosts();
  return Response.json({ ok: true });
}

export async function DELETE(_: Request, { params }: Ctx) {
  const { id } = await params;
  await db.delete(scheduledPosts).where(eq(scheduledPosts.id, id));
  return Response.json({ ok: true });
}
