import { eq } from "drizzle-orm";
import { db } from "@/db";
import { socialAccounts } from "@/db/schema";

type Ctx = { params: Promise<{ id: string }> };

/** Disconnect = forget the tokens. Reconnecting goes through OAuth again. */
export async function PATCH(_: Request, { params }: Ctx) {
  const { id } = await params;
  await db.update(socialAccounts).set({ status: "disconnected", accessToken: "", refreshToken: "", expiresAt: null }).where(eq(socialAccounts.id, id));
  return Response.json({ ok: true });
}

export async function DELETE(_: Request, { params }: Ctx) {
  const { id } = await params;
  await db.delete(socialAccounts).where(eq(socialAccounts.id, id));
  return Response.json({ ok: true });
}
