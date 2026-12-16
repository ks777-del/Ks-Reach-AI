import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { downloadFile, assertPublicUrl } from "./netguard";
import { SOURCE_DIR, UPLOAD_DIR } from "./paths";

export const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";
export const FFPROBE = process.env.FFPROBE_PATH || "ffprobe";
export const YTDLP = process.env.YTDLP_PATH || "yt-dlp";

export type RunResult = { code: number; stdout: string; stderr: string };

/** Spawn a process, never through a shell. Rejects only if the binary can't start. */
export function run(
  cmd: string,
  args: string[],
  opts: { onStdout?: (chunk: string) => void; timeoutMs?: number } = {},
): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = opts.timeoutMs ? setTimeout(() => child.kill("SIGKILL"), opts.timeoutMs) : null;
    child.stdout.on("data", (d: Buffer) => {
      const s = d.toString();
      opts.onStdout?.(s);
      if (!opts.onStdout) stdout = (stdout + s).slice(-200_000);
    });
    child.stderr.on("data", (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-8000);
    });
    child.on("error", (e: NodeJS.ErrnoException) => {
      if (timer) clearTimeout(timer);
      reject(e.code === "ENOENT" ? new Error(`"${cmd}" is not installed or not on PATH.`) : e);
    });
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

const cache: Record<string, Promise<boolean>> = {};
function has(bin: string, arg: string) {
  return (cache[bin] ??= run(bin, [arg], { timeoutMs: 8000 }).then((r) => r.code === 0, () => false));
}
export const ffmpegAvailable = () => has(FFMPEG, "-version");
export const ytdlpAvailable = () => has(YTDLP, "--version");

export async function probeDuration(input: string): Promise<number> {
  try {
    const r = await run(FFPROBE, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", input], { timeoutMs: 30_000 });
    const n = Number(r.stdout.trim());
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

/** width ÷ height of the first video stream, with rotation metadata applied. 0 if unknown. */
export async function probeAspect(input: string): Promise<number> {
  try {
    const r = await run(FFPROBE, ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:stream_side_data=rotation", "-of", "json", input], { timeoutMs: 30_000 });
    const st = JSON.parse(r.stdout).streams?.[0];
    if (!st?.width || !st?.height) return 0;
    const rot = Math.abs(Number(st.side_data_list?.[0]?.rotation ?? 0)) % 180;
    return rot === 90 ? st.height / st.width : st.width / st.height;
  } catch {
    return 0;
  }
}

export async function hasAudioStream(input: string): Promise<boolean> {
  try {
    const r = await run(FFPROBE, ["-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", input], { timeoutMs: 30_000 });
    return r.stdout.trim().length > 0;
  } catch {
    return false;
  }
}

/** ffmpeg/ffprobe only ever read local files: remote bytes are downloaded through the SSRF guard first. */
export function assertLocalInput(input: string) {
  if (/^[a-z][a-z0-9+.-]+:/i.test(input)) throw new Error("Remote media inputs are not allowed.");
}

export const MAX_UPLOAD_BYTES = Math.max(1, Number(process.env.MAX_UPLOAD_MB) || 500) * 1024 * 1024;
export const MAX_DOWNLOAD_BYTES = Math.max(1, Number(process.env.MAX_DOWNLOAD_MB) || 2000) * 1024 * 1024;

/** Hosts yt-dlp may be pointed at. Anything else (generic links) is refused unless YTDLP_ALLOW_ANY=1. */
const YTDLP_HOSTS = ["youtube.com", "youtu.be", "instagram.com", "tiktok.com", "x.com", "twitter.com", "facebook.com", "fb.watch", "fb.com"];
export function ytdlpAllowed(rawUrl: string): boolean {
  if (process.env.YTDLP_ALLOW_ANY === "1") return true;
  let host: string;
  try {
    host = new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return false;
  }
  const extra = (process.env.YTDLP_EXTRA_HOSTS || "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
  return [...YTDLP_HOSTS, ...extra].some((h) => host === h || host.endsWith(`.${h}`));
}

/** "ok" | "bad" (readable but no video stream / not media) | "unknown" (ffprobe missing) */
export async function probeVideo(file: string): Promise<"ok" | "bad" | "unknown"> {
  try {
    const r = await run(FFPROBE, ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_type", "-of", "csv=p=0", file], { timeoutMs: 30_000 });
    return r.code === 0 && r.stdout.includes("video") ? "ok" : "bad";
  } catch {
    return "unknown";
  }
}

type ProjectRef = { kind: string; sourceUrl: string; videoRef: string };

/** Local path inside UPLOAD_DIR for files uploaded through /api/upload, else null. */
export function uploadedPath(sourceUrl: string): string | null {
  const m = sourceUrl.match(/\/api\/media\/([^?#]+)/);
  return m ? path.join(UPLOAD_DIR, path.basename(decodeURIComponent(m[1]))) : null;
}

async function firstFile(dir: string, prefix: string) {
  const names = (await readdir(dir).catch(() => [])).filter((n) => n.startsWith(prefix) && !n.endsWith(".part") && !n.endsWith(".ytdl"));
  return names[0] ? path.join(dir, names[0]) : null;
}

/** Download a page URL with yt-dlp into the shared cache (video, ≤1080p). */
async function ytdlpVideo(url: string): Promise<string> {
  if (!ytdlpAllowed(url)) throw new Error("That site isn't on the download allow-list, so its video can't be fetched. Upload the file instead.");
  await assertPublicUrl(url);
  if (!(await ytdlpAvailable())) {
    throw new Error("Exporting links needs yt-dlp installed on the server (or upload the video file instead).");
  }
  await mkdir(SOURCE_DIR, { recursive: true });
  const key = createHash("sha1").update(url).digest("hex").slice(0, 16);
  const hit = await firstFile(SOURCE_DIR, `${key}.`);
  if (hit) return hit;
  const r = await run(
    YTDLP,
    ["--no-playlist", "--no-progress", "--socket-timeout", "30", "--max-filesize", String(MAX_DOWNLOAD_BYTES), "-f", "bv*[height<=1080]+ba/b[height<=1080]/b", "--merge-output-format", "mp4", "-o", path.join(SOURCE_DIR, `${key}.%(ext)s`), url],
    { timeoutMs: 30 * 60_000 },
  );
  const file = await firstFile(SOURCE_DIR, `${key}.`);
  if (r.code !== 0 || !file) throw new Error(`yt-dlp couldn't download that video. ${r.stderr.split("\n").filter(Boolean).pop() ?? ""}`.trim());
  return file;
}

/** Direct video links are downloaded once into the shared cache; ffmpeg never touches the network. */
async function downloadDirect(url: string): Promise<string> {
  await mkdir(SOURCE_DIR, { recursive: true });
  const ext = path.extname(new URL(url).pathname).toLowerCase() || ".mp4";
  const dest = path.join(SOURCE_DIR, `${createHash("sha1").update(url).digest("hex").slice(0, 16)}${ext}`);
  if (await stat(dest).then((s) => s.size > 0, () => false)) return dest;
  await downloadFile(url, dest, { maxBytes: MAX_DOWNLOAD_BYTES, timeoutMs: 30_000 });
  if ((await probeVideo(dest)) === "bad") {
    await rm(dest, { force: true });
    throw new Error("That link doesn't point to a playable video file.");
  }
  return dest;
}

/** Can we get video bytes for this project at all? (cheap check used before queueing a render) */
export async function canObtainVideo(p: ProjectRef): Promise<boolean> {
  if (uploadedPath(p.sourceUrl)) return true;
  if (p.kind === "file" && /^https?:\/\//i.test(p.sourceUrl)) return true;
  return ytdlpAllowed(p.sourceUrl) && (await ytdlpAvailable());
}

/** A local file path ffmpeg can read for this project's video. */
export async function videoInput(p: ProjectRef): Promise<string> {
  const local = uploadedPath(p.sourceUrl);
  if (local) {
    await stat(local).catch(() => {
      throw new Error("The uploaded file is no longer on disk.");
    });
    return local;
  }
  if (p.kind === "file" && /^https?:\/\//i.test(p.sourceUrl)) return downloadDirect(p.sourceUrl); // direct .mp4 link
  return ytdlpVideo(p.sourceUrl);
}

/** Best-effort media for speech-to-text: uploads and direct links always, other links only with yt-dlp. */
export async function transcriptionInput(p: ProjectRef): Promise<string | null> {
  try {
    return await videoInput(p);
  } catch {
    return null;
  }
}
