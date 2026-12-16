import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { renderFile } from "@/server/render/job";
import { verifySig } from "@/server/social/crypto";

export const dynamic = "force-dynamic";

/** Expiring signed link so Instagram can fetch a finished render. Anything without a valid signature gets a 404. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = new URL(req.url);
  const exp = Number(u.searchParams.get("exp"));
  const sig = u.searchParams.get("sig") ?? "";
  if (!/^[0-9a-f-]{36}$/.test(id) || !exp || exp < Date.now() / 1000 || !verifySig(`render:${id}:${exp}`, sig)) return new Response("Not found", { status: 404 });
  const file = renderFile(id);
  const st = await stat(file).catch(() => null);
  if (!st) return new Response("Not found", { status: 404 });
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  let start = 0, end = st.size - 1, status = 200;
  if (range && (range[1] || range[2])) {
    start = range[1] ? Number(range[1]) : Math.max(0, st.size - Number(range[2]));
    end = range[1] && range[2] ? Math.min(Number(range[2]), st.size - 1) : st.size - 1;
    if (start > end || start >= st.size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${st.size}` } });
    status = 206;
  }
  const headers: Record<string, string> = { "Content-Type": "video/mp4", "Content-Length": String(end - start + 1), "Accept-Ranges": "bytes", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=60" };
  if (status === 206) headers["Content-Range"] = `bytes ${start}-${end}/${st.size}`;
  return new Response(Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream, { status, headers });
}
