import { describe, expect, it } from "vitest";
import { extractJson } from "@/server/llm";
import { overlaps } from "@/server/rank";

describe("extractJson", () => {
  it("parses plain, fenced and chatty replies", () => {
    expect(extractJson<{ a: number }>('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson<{ a: number }>('```json\n{"a":2}\n```')).toEqual({ a: 2 });
    expect(extractJson<{ a: number }>('Sure! Here you go:\n{"a":3}\nHope that helps')).toEqual({ a: 3 });
  });
  it("throws on garbage", () => {
    expect(() => extractJson("no json here")).toThrow();
  });
});

describe("overlaps", () => {
  it("detects overlapping windows", () => {
    expect(overlaps({ start: 0, end: 10 }, { start: 5, end: 20 })).toBe(true); // 5s shared, >15% of 15s
    expect(overlaps({ start: 0, end: 10 }, { start: 9, end: 20 })).toBe(false); // 1s shared is tolerated
    expect(overlaps({ start: 0, end: 10 }, { start: 10, end: 20 })).toBe(false);
  });
});
