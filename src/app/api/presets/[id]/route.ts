import { eq } from "drizzle-orm";
import { db } from "@/db";
import { brandPresets } from "@/db/schema";

export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await db.delete(brandPresets).where(eq(brandPresets.id, id));
  return Response.json({ ok: true });
}
