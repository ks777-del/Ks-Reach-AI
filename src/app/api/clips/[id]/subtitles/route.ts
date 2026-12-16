import { eq } from "drizzle-orm";
import { db } from "@/db";
import { clips, type CaptionStyle, type ClipWord } from "@/db/schema";
import { buildSubtitles } from "@/lib/captions";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const format = new URL(req.url).searchParams.get("format") === "vtt" ? "vtt" : "srt";
  const [c] = await db.select().from(clips).where(eq(clips.id, id));
  if (!c) return new Response("Not found", { status: 404 });
  const body = buildSubtitles(c.words as ClipWord[], c.start, c.end, c.style as CaptionStyle, format);
  const name = c.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase().slice(0, 40) || "clip";
  return new Response(body, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "content-disposition": `attachment; filename="${name}.${format}"`,
    },
  });
}
