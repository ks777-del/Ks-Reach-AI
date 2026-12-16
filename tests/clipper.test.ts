import { describe, expect, it } from "vitest";
import { detectClips, estimatedClips, scoreWindow, wordsFromSegs } from "@/server/clipper";
import type { TranscriptSeg } from "@/db/schema";

const seg = (s: number, e: number, text: string): TranscriptSeg => ({ s, e, text });
const talk = (n: number, start = 0): TranscriptSeg[] =>
  Array.from({ length: n }, (_, i) => seg(start + i * 5, start + i * 5 + 5, `Why does this matter so much ${i}? Because you need to know the 3 secrets right now.`));

describe("wordsFromSegs", () => {
  it("spreads words across a segment that has no word timings", () => {
    const w = wordsFromSegs([seg(10, 14, "one two three four")]);
    expect(w.map((x) => x.t)).toEqual(["one", "two", "three", "four"]);
    expect(w[0].s).toBeCloseTo(10);
    expect(w[3].e).toBeCloseTo(14);
    for (let i = 1; i < w.length; i++) expect(w[i].s).toBeGreaterThanOrEqual(w[i - 1].e - 1e-6);
  });
  it("uses real word timings when Whisper provided them", () => {
    const w = wordsFromSegs([{ s: 0, e: 2, text: "hi there", w: [{ t: "hi", s: 0.1, e: 0.4 }, { t: "there", s: 0.9, e: 1.5 }] }]);
    expect(w).toEqual([expect.objectContaining({ t: "hi", s: 0.1, e: 0.4 }), expect.objectContaining({ t: "there", s: 0.9, e: 1.5 })]);
  });
});

describe("scoreWindow", () => {
  const mk = (text: string) => text.split(" ").map((t, i) => ({ t, s: i * 0.4, e: i * 0.4 + 0.4 }));
  it("gives a question-led, you-addressed opening a higher hook score than a flat one", () => {
    const strong = scoreWindow(mk("Why does nobody tell you this secret about money? It changes everything for your savings and future plans today"), 8, []);
    const flat = scoreWindow(mk("so then we went to the store and we bought some things and then came home and sat down for a while okay"), 8, []);
    expect(strong.breakdown.hook).toBeGreaterThan(flat.breakdown.hook);
    expect(strong.total).toBeGreaterThan(flat.total);
  });
  it("keeps every number in range", () => {
    const r = scoreWindow(mk("wow wow wow wow wow wow wow wow wow wow wow wow"), 5, ["wow"]);
    for (const v of [r.total, ...Object.values(r.breakdown)]) expect(v).toBeGreaterThanOrEqual(0), expect(v).toBeLessThanOrEqual(100);
  });
});

describe("detectClips", () => {
  const segs = talk(40);
  const out = detectClips(segs, { minLen: 15, maxLen: 40, count: 3, prompt: "" });
  it("returns clips within the requested length and count", () => {
    expect(out.length).toBeGreaterThan(0);
    expect(out.length).toBeLessThanOrEqual(3);
    for (const c of out) {
      expect(c.end - c.start).toBeGreaterThanOrEqual(14);
      expect(c.end - c.start).toBeLessThanOrEqual(41);
      expect(c.words.length).toBeGreaterThan(5);
      expect(c.title.length).toBeGreaterThan(0);
    }
  });
  it("never returns clips that overlap by more than 15%", () => {
    const s = [...out].sort((a, b) => a.start - b.start);
    for (let i = 1; i < s.length; i++) expect(s[i - 1].end - s[i].start).toBeLessThanOrEqual(0.15 * (s[i].end - s[i].start) + 0.01);
  });
  it("returns nothing for a near-empty transcript", () => {
    expect(detectClips([seg(0, 2, "hello there")], { minLen: 15, maxLen: 40, count: 3, prompt: "" })).toEqual([]);
  });
});

describe("estimatedClips", () => {
  it("falls back to evenly spaced windows inside the video", () => {
    const c = estimatedClips("My talk", 300, { minLen: 20, maxLen: 40, count: 3 });
    expect(c).toHaveLength(3);
    for (const x of c) {
      expect(x.start).toBeGreaterThanOrEqual(0);
      expect(x.end).toBeLessThanOrEqual(300);
      expect(x.end).toBeGreaterThan(x.start);
    }
  });
});
