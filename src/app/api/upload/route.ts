import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { MAX_UPLOAD_BYTES, probeVideo } from "@/server/media";
import { UPLOAD_DIR } from "@/server/paths";
import { limit } from "@/server/ratelimit";

export const dynamic = "force-dynamic";
const EXTS = [".mp4", ".webm", ".mov", ".m4v"];

/** Raw-body upload: `POST /api/upload?name=clip.mp4` with the file as the request body. Streams to disk, never into memory. */
export async function POST(req: Request) {
  const limited = await limit(req, "upload", 20, 3600);
  if (limited) return limited;

  const name = new URL(req.url).searchParams.get("name") ?? "";
  const ext = path.extname(name).toLowerCase();
  if (!EXTS.includes(ext)) return Response.json({ error: "Upload an MP4, MOV or WebM file." }, { status: 400 });
  if (!req.body) return Response.json({ error: "No file" }, { status: 400 });
  const declared = Number(req.headers.get("content-length") || 0);
  const mb = Math.round(MAX_UPLOAD_BYTES / 1024 / 1024);
  if (declared > MAX_UPLOAD_BYTES) return Response.json({ error: `Max file size is ${mb} MB.` }, { status: 413 });

  await mkdir(UPLOAD_DIR, { recursive: true });
  const stored = `${randomUUID()}${ext}`;
  const dest = path.join(UPLOAD_DIR, stored);
  let seen = 0;
  const cap = new Transform({
    transform(chunk, _enc, cb) {
      seen += chunk.length;
      cb(seen > MAX_UPLOAD_BYTES ? new Error("TOO_BIG") : null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(req.body as never), cap, createWriteStream(dest, { flags: "wx" }));
  } catch (e) {
    await rm(dest, { force: true });
    return e instanceof Error && e.message === "TOO_BIG"
      ? Response.json({ error: `Max file size is ${mb} MB.` }, { status: 413 })
      : Response.json({ error: "Upload was interrupted. Please try again." }, { status: 400 });
  }
  if (!seen) {
    await rm(dest, { force: true });
    return Response.json({ error: "The file is empty." }, { status: 400 });
  }
  // the extension is just a label: make sure ffprobe really sees a video stream
  if ((await probeVideo(dest)) === "bad") {
    await rm(dest, { force: true });
    return Response.json({ error: "That file doesn't look like a playable video." }, { status: 400 });
  }
  return Response.json({ url: `/api/media/${stored}`, name });
}
