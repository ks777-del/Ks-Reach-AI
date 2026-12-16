import { eq } from "drizzle-orm";
import { db } from "@/db";
import { clips, type ClipWord } from "@/db/schema";
import { writeCopy } from "@/server/copywriter";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [c] = await db.select().from(clips).where(eq(clips.id, id));
  if (!c) return Response.json({ error: "Not found" }, { status: 404 });
  const text = (c.words as ClipWord[]).filter((w) => !w.cut).map((w) => w.t).join(" ");
  return Response.json(writeCopy(c.title, text, c.hashtags));
}
