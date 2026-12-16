import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_EDIT, PRESETS, frameGeometry } from "@/lib/captions";
import { renderClip, videoGraph } from "@/server/render/render";

const g = (o: Partial<Parameters<typeof videoGraph>[0]> = {}) =>
  videoGraph({ keep: [[0, 10]], D0: 10, hasAudio: true, W: 1080, RH: 1920, zoom: 1, pan: 0, srcAspect: 0, blur: false, ...o }).join(";");

describe("videoGraph", () => {
  it("uncut clip is a straight pass-through with audio", () => {
    const s = g();
    expect(s).toContain("[0:v]setpts=PTS-STARTPTS[vc]");
    expect(s).toContain("[0:a]asetpts=PTS-STARTPTS[ac]");
    expect(s).not.toContain("concat");
    expect(s).toMatch(/\[vid\]$/);
  });
  it("cut words become trim + concat, with short audio fades", () => {
    const s = g({ keep: [[0, 3], [4, 10]] });
    expect(s).toContain("trim=start=0.000:end=3.000");
    expect(s).toContain("trim=start=4.000:end=10.000");
    expect(s).toContain("afade=t=in");
    expect(s).toContain("concat=n=2:v=1:a=1[vc][ac]");
  });
  it("silent sources get no audio filters", () => {
    const s = g({ keep: [[0, 3], [4, 10]], hasAudio: false });
    expect(s).not.toContain("atrim");
    expect(s).toContain("concat=n=2:v=1:a=0[vc]");
  });
  it("crops to the target size, centred at pan 0", () => {
    const s = g();
    expect(s).toContain("crop=w=1080:h=1920:x='(iw-1080)/2*(1-0/100)'");
  });
  it("pan ±100 slides the crop to the video's edges", () => {
    expect(g({ pan: 100 })).toContain("(1-100/100)"); // x = 0 → left edge
    expect(g({ pan: -100 })).toContain("(1--100/100)"); // x = iw-W → right edge
  });
  it("zoom scales before the crop", () => {
    expect(g({ zoom: 1.5 })).toContain("*1.5*iw/2");
  });
  it("blur-fit is used only for a portrait source going to a wider frame", () => {
    expect(g({ W: 1920, RH: 1080, blur: true, srcAspect: 0.5625 })).toContain("boxblur");
    expect(g({ W: 1920, RH: 1080, blur: true, srcAspect: 1.7778 })).not.toContain("boxblur");
    expect(g({ W: 1920, RH: 1080, blur: false, srcAspect: 0.5625 })).not.toContain("boxblur");
  });
});

describe("frameGeometry (preview ↔ renderer contract)", () => {
  it("a 16:9 video in a 9:16 frame overflows by ~3.2 frame widths", () => {
    const f = frameGeometry({ aspect: "9:16", background: "none", zoom: 1, fit: "cover" }, 16 / 9);
    expect(f.m).toBeCloseTo((16 / 9) / (9 / 16), 2);
    expect(f.overflow).toBeCloseTo((f.m - 1) / 2, 5);
  });
  it("split-screen shrinks the video region", () => {
    const full = frameGeometry({ aspect: "9:16", background: "none", zoom: 1 }, 16 / 9);
    const split = frameGeometry({ aspect: "9:16", background: "gradient", zoom: 1 }, 16 / 9);
    expect(split.m).toBeLessThan(full.m);
  });
  it("blur fit never crops", () => {
    const f = frameGeometry({ aspect: "16:9", background: "none", zoom: 1, fit: "blur" }, 9 / 16);
    expect(f.blurFit).toBe(true);
  });
});

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
describe.skipIf(!hasFfmpeg)("renderClip (real ffmpeg)", () => {
  it("renders a centred 1080x1920 H.264 file with the marker in the middle", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "rc-"));
    try {
      const src = path.join(dir, "src.mp4");
      // 16:9 source with a 40px white column exactly in the middle
      const r = spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=c=black:s=640x360:d=2:r=10,drawbox=x=300:y=0:w=40:h=360:c=white:t=fill", "-f", "lavfi", "-i", "sine=d=2", "-shortest", "-pix_fmt", "yuv420p", src]);
      expect(r.status).toBe(0);
      const out = path.join(dir, "out.mp4");
      await renderClip({
        spec: { title: "t", start: 0, end: 2, words: [], style: PRESETS[0].style, edit: { ...DEFAULT_EDIT, captionsEnabled: false, hookEnabled: false, progressBar: false } },
        input: src,
        output: out,
      });
      const probe = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,codec_name", "-of", "csv=p=0", out]).stdout.toString().trim();
      expect(probe).toBe("h264,1080,1920");
      const raw = spawnSync("ffmpeg", ["-v", "error", "-ss", "0.5", "-i", out, "-frames:v", "1", "-vf", "crop=1080:1:0:960,format=gray", "-f", "rawvideo", "-"], { maxBuffer: 1e7 }).stdout;
      const bright = [...raw].map((v, i) => (v > 200 ? i : -1)).filter((i) => i >= 0);
      expect(bright.length).toBeGreaterThan(10);
      const mid = (bright[0] + bright[bright.length - 1]) / 2;
      expect(Math.abs(mid - 540)).toBeLessThan(6);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
