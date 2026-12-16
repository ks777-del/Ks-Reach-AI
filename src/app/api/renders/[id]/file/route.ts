import { eq } from "drizzle-orm";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { db } from "@/db";
import { renders } from "@/db/schema";
import { renderFile } from "@/server/render/job";

export const dynamic = "force-dynamic";

/** Streams the finished MP4 (supports Range for in-browser preview). Add ?download=1 to force a save dialog. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [r] = await db.select().from(renders).where(eq(renders.id, id));
  if (!r || r.status !== "done") return new Response("Not found", { status: 404 });
  const file = renderFile(id);
  const st = await stat(file).catch(() => null);
  if (!st) return new Response("This export has expired — render it again.", { status: 410 });

  const slug = (r.spec.title || "clip").normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "clip";
  const headers: Record<string, string> = { "content-type": "video/mp4", "accept-ranges": "bytes" };
  if (new URL(req.url).searchParams.get("download")) headers["content-disposition"] = `attachment; filename="${slug}.mp4"`;

  const range = req.headers.get("range")?.match(/bytes=(\d*)-(\d*)/);
  if (range) {
    const start = range[1] ? Number(range[1]) : 0;
    const end = range[2] ? Math.min(Number(range[2]), st.size - 1) : st.size - 1;
    if (start > end || start >= st.size) return new Response(null, { status: 416, headers: { "content-range": `bytes */${st.size}` } });
    return new Response(Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream, {
      status: 206,
      headers: { ...headers, "content-range": `bytes ${start}-${end}/${st.size}`, "content-length": String(end - start + 1) },
    });
  }
  return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, { headers: { ...headers, "content-length": String(st.size) } });
}
