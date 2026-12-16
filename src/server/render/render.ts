import { spawn } from "node:child_process";
import { mkdir, rename, rm, stat, symlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import type { RenderSpec } from "@/db/schema";
import { cutRanges } from "@/lib/captions";
import { FFMPEG, assertLocalInput, hasAudioStream, probeAspect } from "../media";
import { FONTS_DIR, TMP_DIR } from "../paths";
import { buildAss } from "./ass";

const SIZES = { "9:16": [1080, 1920], "1:1": [1080, 1080], "16:9": [1920, 1080] } as const;
const FPS = 30;

/** Expression helper: piecewise-linear loop through colours across u in [0, n). */
function palette(stops: [number, number, number][], ch: 0 | 1 | 2, u: string) {
  const n = stops.length;
  let expr = "";
  for (let k = n - 1; k >= 0; k--) {
    const a = stops[k][ch];
    const b = stops[(k + 1) % n][ch];
    const seg = `(${a}+(${b - a})*(${u}-${k}))`;
    expr = k === n - 1 ? seg : `if(lt(${u},${k + 1}),${seg},${expr})`;
  }
  return expr;
}

/** lavfi source for the Layout tab's animated backgrounds (one geq frame, then cheap scroll / hue). */
function backgroundSource(kind: string, W: number, H: number): string {
  const head = `nullsrc=s=${W}x${H}:r=${FPS},trim=end_frame=1,format=gbrp`;
  const tail = (scroll: string) => `,loop=loop=-1:size=1,setpts=N/(${FPS}*TB)${scroll},format=yuv420p`;
  const two = (cond: string, a: [number, number, number], b: [number, number, number]) =>
    `geq=r='if(${cond},${a[0]},${b[0]})':g='if(${cond},${a[1]},${b[1]})':b='if(${cond},${a[2]},${b[2]})'`;
  switch (kind) {
    case "checker": {
      const T = W / 10;
      return `${head},${two(`eq(mod(floor(X/${T})+floor(Y/${T}),2),0)`, [255, 210, 63], [23, 19, 15])}${tail(",scroll=horizontal=0.002")}`;
    }
    case "stripes": {
      const S = W / 24;
      return `${head},${two(`eq(mod(floor((X+Y)/${S}),2),0)`, [255, 179, 209], [251, 247, 240])}${tail(",scroll=horizontal=0.003")}`;
    }
    case "dots": {
      const T = W / 12;
      return `${head},${two(`lt(hypot(mod(X,${T})-${T / 2},mod(Y,${T})-${T / 2}),${(0.28 * T).toFixed(1)})`, [251, 247, 240], [52, 70, 255])}${tail(",scroll=horizontal=0.002")}`;
    }
    case "waves": {
      const P = W / 18;
      return `${head},${two(`lt(mod(hypot(X-${W / 2},Y-${(H * 1.2).toFixed(0)}),${P}),${(0.8 * P).toFixed(1)})`, [168, 230, 195], [23, 19, 15])}${tail("")},hue=h='t*30'`;
    }
    default: {
      const stops: [number, number, number][] = [[255, 90, 54], [255, 210, 63], [168, 230, 195], [52, 70, 255]];
      const u = `mod((X+0.6*Y)/${W}*${stops.length},${stops.length})`;
      return `${head},geq=r='${palette(stops, 0, u)}':g='${palette(stops, 1, u)}':b='${palette(stops, 2, u)}'${tail(",scroll=horizontal=0.002")}`;
    }
  }
}

export type RenderJob = {
  spec: RenderSpec;
  /** local path or http(s) URL */
  input: string;
  output: string;
  onProgress?: (pct: number) => void;
};

/**
 * Crops/frames the source like the editor does, applies word cuts, burns in captions + hook + progress bar,
 * and encodes an H.264/AAC MP4.
 */

export type GraphIn = { keep: [number, number][]; D0: number; hasAudio: boolean; W: number; RH: number; zoom: number; pan: number; srcAspect: number; blur: boolean };

/** The trim/concat + crop part of the ffmpeg filter graph. Pure, so it can be unit-tested. Produces labels [vid] (video) and [ac] (audio, if any). */
export function videoGraph(p: GraphIn): string[] {
  const { keep, D0, hasAudio, W, RH, zoom, pan, srcAspect, blur } = p;
  const g: string[] = [];
  const k = keep.length;
  if (k === 1 && keep[0][0] === 0 && Math.abs(keep[0][1] - D0) < 0.06) {
    g.push("[0:v]setpts=PTS-STARTPTS[vc]");
    if (hasAudio) g.push("[0:a]asetpts=PTS-STARTPTS[ac]");
  } else {
    keep.forEach(([a, b], i) => {
      g.push(`[0:v]trim=start=${a.toFixed(3)}:end=${b.toFixed(3)},setpts=PTS-STARTPTS[v${i}]`);
      if (hasAudio) {
        const len = b - a;
        g.push(`[0:a]atrim=start=${a.toFixed(3)}:end=${b.toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.02,afade=t=out:st=${Math.max(0, len - 0.02).toFixed(3)}:d=0.02[a${i}]`);
      }
    });
    const ins = keep.map((_, i) => `[v${i}]${hasAudio ? `[a${i}]` : ""}`).join("");
    g.push(`${ins}concat=n=${k}:v=1:a=${hasAudio ? 1 : 0}[vc]${hasAudio ? "[ac]" : ""}`);
  }
  if (blur && srcAspect && srcAspect < W / RH) {
    // whole frame, letterboxed over a blurred, enlarged copy of itself
    g.push(
      `[vc]split[bgs][fgs];[bgs]scale=${W}:${RH}:force_original_aspect_ratio=increase,crop=${W}:${RH},boxblur=28:3,eq=brightness=-0.08[bgb];` +
        `[fgs]scale=${W}:${RH}:force_original_aspect_ratio=decrease[fgf];[bgb][fgf]overlay=(W-w)/2:(H-h)/2,setsar=1,fps=${FPS}[vid]`,
    );
  } else {
    // "cover" the region, then zoom/pan exactly like the editor stage does
    g.push(
      `[vc]scale=w='trunc(max(${W}/iw,${RH}/ih)*${zoom}*iw/2)*2':h='trunc(max(${W}/iw,${RH}/ih)*${zoom}*ih/2)*2',setsar=1,` +
        `crop=w=${W}:h=${RH}:x='(iw-${W})/2*(1-${pan}/100)':y='(ih-${RH})/2',fps=${FPS}[vid]`,
    );
  }
  return g;
}

export async function renderClip(job: RenderJob) {
  assertLocalInput(job.input);
  const { spec } = job;
  const { edit } = spec;
  const [W, H] = SIZES[edit.aspect] ?? SIZES["9:16"];
  const split = edit.background !== "none" && edit.aspect !== "16:9";
  const BH = split ? Math.round((H * 0.44) / 2) * 2 : 0;
  const RH = H - BH;
  const zoom = Math.max(1, Math.min(3, edit.zoom || 1));
  const pan = Math.max(-100, Math.min(100, edit.panX || 0));

  const D0 = Math.max(0.2, spec.end - spec.start);
  const cuts = cutRanges(spec.words, spec.end)
    .map((c) => ({ s: Math.max(0, c.s - spec.start), e: Math.min(D0, c.e - spec.start) }))
    .filter((c) => c.e - c.s > 0.01);
  const keep: [number, number][] = [];
  let at = 0;
  for (const c of cuts) {
    if (c.s - at > 0.05) keep.push([at, c.s]);
    at = Math.max(at, c.e);
  }
  if (D0 - at > 0.05) keep.push([at, D0]);
  if (!keep.length) keep.push([0, D0]);

  const { ass, duration } = buildAss({ words: spec.words, start: spec.start, end: spec.end, style: spec.style, edit, hookText: edit.hookText, W, H });

  const hasAudio = await hasAudioStream(job.input);
  const work = path.join(TMP_DIR, `render-${randomUUID()}`);
  await mkdir(work, { recursive: true });
  await mkdir(path.dirname(job.output), { recursive: true });
  const partial = job.output + ".part.mp4";

  try {
    // ffmpeg runs inside `work` so the filter graph only ever sees short, escape-free relative paths
    await writeFile(path.join(work, "sub.ass"), ass, "utf8");
    const hasFonts = await stat(FONTS_DIR).then((s) => s.isDirectory(), () => false);
    if (hasFonts) await symlink(FONTS_DIR, path.join(work, "fonts"));

    const srcAspect = edit.fit === "blur" ? await probeAspect(job.input) : 0;
    const g = videoGraph({ keep, D0, hasAudio, W, RH, zoom, pan, srcAspect, blur: edit.fit === "blur" });
    let frame = "[vid]";
    const inputs: string[] = ["-ss", spec.start.toFixed(3), "-t", D0.toFixed(3), "-i", job.input];
    let nextIn = 1;
    let audioMap = hasAudio ? "[ac]" : "";
    if (!hasAudio) {
      inputs.push("-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo");
      audioMap = `${nextIn++}:a`;
    }
    if (split) {
      inputs.push("-f", "lavfi", "-i", backgroundSource(edit.background, W, BH));
      g.push(`[vid][${nextIn}:v]vstack=inputs=2[stack]`);
      frame = "[stack]";
      nextIn++;
    }
    g.push(`${frame}ass=filename=sub.ass${hasFonts ? ":fontsdir=fonts" : ""}[out]`);

    const preset = process.env.RENDER_PRESET || "veryfast";
    const crf = process.env.RENDER_CRF || "20";
    const args = [
      "-y", "-hide_banner", "-v", "error", "-nostats", "-progress", "pipe:1",
      ...inputs,
      "-filter_complex", g.join(";"),
      "-map", "[out]", "-map", audioMap,
      "-t", duration.toFixed(3),
      "-c:v", "libx264", "-preset", preset, "-crf", crf, "-pix_fmt", "yuv420p", "-r", String(FPS),
      "-c:a", "aac", "-b:a", "160k", "-ar", "44100",
      "-movflags", "+faststart",
      partial,
    ];

    let buf = "";
    const res = await runIn(work, FFMPEG, args, (chunk) => {
      buf += chunk;
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const l of lines) {
        const m = l.match(/^out_time_(?:us|ms)=(\d+)/);
        if (m) job.onProgress?.(Math.min(99, Math.round((Number(m[1]) / 1e6 / duration) * 100)));
      }
    });
    if (res.code !== 0) throw new Error(`ffmpeg failed: ${res.stderr.split("\n").filter(Boolean).slice(-3).join(" ")}`);
    const st = await stat(partial);
    if (!st.size) throw new Error("ffmpeg produced an empty file.");
    await rename(partial, job.output);
    job.onProgress?.(100);
    return { sizeBytes: st.size, duration, width: W, height: H };
  } finally {
    await rm(work, { recursive: true, force: true }).catch(() => {});
    await rm(partial, { force: true }).catch(() => {});
  }
}

/** like run() but with a working directory and streamed stdout */
async function runIn(cwd: string, cmd: string, args: string[], onStdout: (s: string) => void) {
  return new Promise<{ code: number; stderr: string }>((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    child.stdout.on("data", (d: Buffer) => onStdout(d.toString()));
    child.stderr.on("data", (d: Buffer) => (stderr = (stderr + d.toString()).slice(-8000)));
    child.on("error", (e: NodeJS.ErrnoException) => reject(e.code === "ENOENT" ? new Error(`"${cmd}" is not installed or not on PATH.`) : e));
    child.on("close", (code) => resolve({ code: code ?? 1, stderr }));
  });
}
