import type { ClipWord } from "@/db/schema";
import { describe, expect, it } from "vitest";
import { DEFAULT_EDIT, PRESETS } from "@/lib/captions";
import { buildAss } from "@/server/render/ass";

const words = (...ts: string[]): ClipWord[] => ts.map((t, i) => ({ t, s: 10 + i * 0.5, e: 10 + i * 0.5 + 0.5 }));
const base = { start: 10, end: 14, W: 1080, H: 1920, style: PRESETS[0].style };
const edit = { ...DEFAULT_EDIT, hookEnabled: false, progressBar: false };
const events = (ass: string) => ass.split("\n").filter((l) => l.startsWith("Dialogue:"));

describe("buildAss", () => {
  it("declares the output resolution and a style section", () => {
    const { ass } = buildAss({ ...base, words: words("hello", "brave", "world"), edit, hookText: "" });
    expect(ass).toContain("PlayResX: 1080");
    expect(ass).toContain("PlayResY: 1920");
    expect(ass).toContain("[V4+ Styles]");
    expect(events(ass).length).toBeGreaterThan(0);
  });
  it("uppercases when the style asks for it", () => {
    const style = { ...PRESETS[0].style, uppercase: true };
    const { ass } = buildAss({ ...base, style, words: words("quiet", "words"), edit, hookText: "" });
    expect(ass).toContain("QUIET");
  });
  it("adds a hook banner and progress bar only when enabled", () => {
    const off = buildAss({ ...base, words: words("a", "b", "c"), edit, hookText: "NOBODY TELLS YOU" });
    const on = buildAss({ ...base, words: words("a", "b", "c"), edit: { ...edit, hookEnabled: true, hookText: "NOBODY TELLS YOU", progressBar: true }, hookText: "NOBODY TELLS YOU" });
    expect(off.ass).not.toContain("NOBODY TELLS YOU");
    expect(on.ass).toContain("NOBODY TELLS YOU");
    expect(events(on.ass).length).toBeGreaterThan(events(off.ass).length);
  });
  it("drops cut words and shortens the timeline", () => {
    const w = words("keep", "um", "this", "part");
    w[1].cut = true;
    const cutRes = buildAss({ ...base, words: w, edit, hookText: "" });
    const fullRes = buildAss({ ...base, words: words("keep", "um", "this", "part"), edit, hookText: "" });
    expect(cutRes.ass).not.toMatch(/\bum\b/i);
    expect(cutRes.duration).toBeLessThan(fullRes.duration);
  });
  it("produces no caption events when subtitles are off", () => {
    const { ass } = buildAss({ ...base, words: words("a", "b"), edit: { ...edit, captionsEnabled: false }, hookText: "" });
    expect(events(ass)).toHaveLength(0);
  });
});
