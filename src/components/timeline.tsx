"use client";

import { useEffect, useMemo, useRef } from "react";
import { cutRanges, fmtTime, type ClipWord } from "@/lib/captions";

/** Trim / playhead timeline over a fixed context window of the source video */
export function Timeline({
  ctx, start, end, t, words, onTrim, onSeek,
}: {
  ctx: [number, number]; start: number; end: number; t: number; words: ClipWord[];
  onTrim: (s: number, e: number) => void; onSeek: (t: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<null | "start" | "end" | "seek" | "move">(null);
  const grab = useRef(0);
  const live = useRef({ start, end, ctx });
  live.current = { start, end, ctx };
  const cbs = useRef({ onTrim, onSeek });
  cbs.current = { onTrim, onSeek };
  const span = ctx[1] - ctx[0];
  const pct = (x: number) => ((x - ctx[0]) / span) * 100;
  const cuts = useMemo(() => cutRanges(words, end), [words, end]);

  useEffect(() => {
    const toTime = (clientX: number) => {
      const r = box.current!.getBoundingClientRect();
      const { ctx } = live.current;
      return ctx[0] + Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * (ctx[1] - ctx[0]);
    };
    const move = (e: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const tt = toTime(e.clientX);
      const { start, end, ctx } = live.current;
      if (d === "start") cbs.current.onTrim(Math.max(ctx[0], Math.min(+tt.toFixed(2), end - 1)), end);
      else if (d === "end") cbs.current.onTrim(start, Math.min(ctx[1], Math.max(+tt.toFixed(2), start + 1)));
      else if (d === "seek") cbs.current.onSeek(Math.max(start, Math.min(end - 0.05, tt)));
      else if (d === "move") {
        const len = end - start;
        const ns = Math.max(ctx[0], Math.min(ctx[1] - len, tt - grab.current));
        cbs.current.onTrim(+ns.toFixed(2), +(ns + len).toFixed(2));
      }
    };
    const up = () => (drag.current = null);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, []);

  const ticks = useMemo(() => {
    const n = 6;
    return Array.from({ length: n + 1 }, (_, i) => ctx[0] + (span * i) / n);
  }, [ctx, span]);

  return (
    <div className="select-none">
      <div className="mb-1 flex justify-between font-mono text-[10px] opacity-60">
        {ticks.map((x, i) => <span key={i}>{fmtTime(x)}</span>)}
      </div>
      <div
        ref={box}
        className="relative h-24 cursor-pointer touch-none overflow-hidden rounded-2xl border-2 border-ink bg-ink"
        onPointerDown={(e) => {
          const r = box.current!.getBoundingClientRect();
          const tt = ctx[0] + ((e.clientX - r.left) / r.width) * span;
          if (tt >= start && tt <= end) {
            drag.current = "seek";
            onSeek(Math.max(start, Math.min(end - 0.05, tt)));
          }
        }}
      >
        {/* word ticks */}
        {words.map((w, i) => (
          <div
            key={i}
            className="absolute bottom-3"
            style={{
              left: `${pct(w.s)}%`,
              width: `${Math.max(0.15, pct(w.e) - pct(w.s) - 0.1)}%`,
              height: `${22 + ((w.t.length * 7) % 40)}%`,
              background: w.cut ? "#FF5A36" : "#F3ECE0",
              opacity: w.cut ? 0.5 : 0.85,
              borderRadius: 3,
            }}
          />
        ))}
        {/* dim outside */}
        <div className="pointer-events-none absolute inset-y-0 left-0 bg-black/60" style={{ width: `${pct(start)}%` }} />
        <div className="pointer-events-none absolute inset-y-0 right-0 bg-black/60" style={{ width: `${100 - pct(end)}%` }} />
        {/* active region (drag to move) */}
        <div
          className="absolute inset-y-0 cursor-grab border-y-4 border-butter active:cursor-grabbing"
          style={{ left: `${pct(start)}%`, width: `${pct(end) - pct(start)}%` }}
          onPointerDown={(e) => {
            e.stopPropagation();
            const r = box.current!.getBoundingClientRect();
            const tt = ctx[0] + ((e.clientX - r.left) / r.width) * span;
            grab.current = tt - start;
            drag.current = e.altKey || e.metaKey ? "move" : "seek";
            if (drag.current === "seek") cbs.current.onSeek(Math.max(start, Math.min(end - 0.05, tt)));
          }}
        >
          {cuts.map((c, i) => (
            <div
              key={i}
              className="absolute inset-y-0 border-x-2 border-tomato"
              style={{
                left: `${((c.s - start) / (end - start)) * 100}%`,
                width: `${((c.e - c.s) / (end - start)) * 100}%`,
                background: "repeating-linear-gradient(45deg, rgba(255,90,54,.55) 0 5px, rgba(255,90,54,.15) 5px 10px)",
              }}
            />
          ))}
        </div>
        {/* handles */}
        {(["start", "end"] as const).map((h) => (
          <div
            key={h}
            role="slider"
            aria-label={h === "start" ? "Trim start" : "Trim end"}
            aria-valuenow={h === "start" ? start : end}
            className="absolute inset-y-0 z-10 grid w-4 -translate-x-1/2 cursor-ew-resize place-items-center rounded-md border-2 border-ink bg-butter"
            style={{ left: `${pct(h === "start" ? start : end)}%` }}
            onPointerDown={(e) => {
              e.stopPropagation();
              drag.current = h;
            }}
          >
            <div className="h-6 w-0.5 rounded bg-ink" />
          </div>
        ))}
        {/* playhead */}
        <div className="pointer-events-none absolute inset-y-0 z-20 w-0.5 bg-tomato" style={{ left: `${pct(Math.max(start, Math.min(end, t)))}%` }}>
          <div className="absolute -top-0.5 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full border-2 border-ink bg-tomato" />
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5">
          <span className="label">Start</span>
          <button className="chip hover:bg-butter" onClick={() => onTrim(Math.max(ctx[0], +(start - 0.5).toFixed(2)), end)}>−0.5</button>
          <span className="font-mono font-bold">{fmtTime(start)}</span>
          <button className="chip hover:bg-butter" onClick={() => onTrim(Math.min(end - 1, +(start + 0.5).toFixed(2)), end)}>+0.5</button>
        </div>
        <span className="font-mono opacity-60">Drag handles to trim · Alt-drag the clip to slide it</span>
        <div className="flex items-center gap-1.5">
          <span className="label">End</span>
          <button className="chip hover:bg-butter" onClick={() => onTrim(start, Math.max(start + 1, +(end - 0.5).toFixed(2)))}>−0.5</button>
          <span className="font-mono font-bold">{fmtTime(end)}</span>
          <button className="chip hover:bg-butter" onClick={() => onTrim(start, Math.min(ctx[1], +(end + 0.5).toFixed(2)))}>+0.5</button>
        </div>
      </div>
    </div>
  );
}
