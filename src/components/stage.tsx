"use client";

import { useMemo, type CSSProperties, type ReactNode } from "react";
import { ASPECTS, fontCss, frameGeometry, type CaptionStyle, type ClipEdit, type ClipWord } from "@/lib/captions";

/** Renders the animated subtitle for source-time `t` */
export function CaptionOverlay({ words, t, style, preview }: { words: ClipWord[]; t: number; style: CaptionStyle; preview?: boolean }) {
  const live = useMemo(() => words.filter((w) => !w.cut), [words]);
  let idx = -1;
  for (let i = 0; i < live.length; i++) {
    if (live[i].s <= t + 0.02) idx = i;
    else break;
  }
  if (idx < 0 || !live[idx]) return null;
  if (!preview && t > live[idx].e + 0.9) return null;

  const n = Math.max(1, style.wordsPerLine);
  const g = Math.floor(idx / n);
  const grp = live.slice(g * n, g * n + n);

  const shadow =
    style.shadow === "hard"
      ? "0.4cqw 0.4cqw 0 rgba(0,0,0,0.9)"
      : style.shadow === "soft"
        ? "0 0.4cqw 1.4cqw rgba(0,0,0,0.65)"
        : style.shadow === "glow"
          ? `0 0 1.6cqw ${style.activeColor}, 0 0 3.5cqw ${style.activeColor}88`
          : "none";

  const pos: CSSProperties =
    style.position === "top" ? { top: "13%" } : style.position === "middle" ? { top: "50%", transform: "translateY(-50%)" } : { bottom: "14%" };

  const lineStyle: CSSProperties = {
    fontFamily: fontCss(style.fontKey),
    fontSize: `${style.size}cqw`,
    lineHeight: 1.12,
    textTransform: style.uppercase ? "uppercase" : "none",
    textAlign: "center",
    color: style.color,
    textShadow: shadow,
    WebkitTextStroke: style.strokeWidth ? `${style.strokeWidth * 0.14}cqw ${style.strokeColor}` : undefined,
    paintOrder: "stroke fill",
    background: style.bgColor || undefined,
    padding: style.bgColor ? "0.25em 0.5em" : undefined,
    borderRadius: style.bgColor ? "0.3em" : undefined,
    maxWidth: "92%",
    letterSpacing: "0.01em",
  };

  return (
    <div className="pointer-events-none absolute inset-x-0 z-20 flex justify-center" style={pos}>
      <div style={lineStyle}>
        {grp.map((w, i) => {
          const gi = g * n + i;
          const active = gi === idx;
          if (style.anim === "typewriter" && gi > idx) return null;
          const animClass = active
            ? style.anim === "pop"
              ? "cap-pop"
              : style.anim === "bounce"
                ? "cap-bounce"
                : style.anim === "shake"
                  ? "cap-shake"
                  : style.anim === "slide"
                    ? "cap-slide"
                    : style.anim === "karaoke"
                      ? "cap-karaoke"
                      : ""
            : "";
          return (
            <span
              key={`${gi}-${active ? "a" : "i"}`}
              className={`inline-block ${animClass}`}
              style={{
                margin: "0 0.12em",
                color: active ? style.activeColor : style.color,
                background: active && style.activeBg ? style.activeBg : undefined,
                borderRadius: active && style.activeBg ? "0.22em" : undefined,
                padding: active && style.activeBg ? "0 0.2em" : undefined,
                WebkitTextStroke: style.strokeWidth ? `${style.strokeWidth * 0.14}cqw ${style.strokeColor}` : undefined,
              }}
            >
              {w.t}
            </span>
          );
        })}
      </div>
    </div>
  );
}

export function BackgroundFx({ kind }: { kind: string }) {
  return <div className={`absolute inset-0 bgfx-${kind}`} />;
}

/** The framed output: media layer + split-screen + hook banner + captions + progress */
export function StageFrame({
  edit,
  style,
  words,
  t,
  start,
  end,
  media,
  className = "",
  forceHook,
  mediaAspect = 16 / 9,
}: {
  edit: ClipEdit;
  style: CaptionStyle;
  words: ClipWord[];
  t: number;
  start: number;
  end: number;
  media: ReactNode;
  className?: string;
  forceHook?: boolean;
  /** width ÷ height of the source video */
  mediaAspect?: number;
}) {
  const { split, cover, overflow, blurFit } = frameGeometry(edit, mediaAspect);
  const pan = Math.max(-100, Math.min(100, edit.panX));
  // the media box has the video's own shape and covers the frame; it is centred, then slid by `pan`
  const box: CSSProperties =
    blurFit
      ? { top: 0, height: "100%", left: "50%", width: `${cover * 100}%`, transform: "translateX(-50%)" }
      : cover >= 1
      ? { top: 0, height: "100%", left: "50%", width: `${cover * 100}%`, transform: "translateX(-50%)" }
      : { left: 0, width: "100%", top: "50%", height: `${(1 / cover) * 100}%`, transform: "translateY(-50%)" };
  const showHook = edit.hookEnabled && edit.hookText && (forceHook || t - start < 3.5);
  const pct = Math.max(0, Math.min(1, (t - start) / Math.max(0.1, end - start)));
  return (
    <div
      className={`relative overflow-hidden bg-ink ${className}`}
      style={{ aspectRatio: ASPECTS[edit.aspect], containerType: "inline-size" }}
    >
      {split && (
        <div className="absolute inset-x-0 bottom-0 overflow-hidden" style={{ height: "44%" }}>
          <BackgroundFx kind={edit.background} />
        </div>
      )}
      <div className="absolute inset-x-0 top-0 overflow-hidden bg-black" style={{ height: split ? "56%" : "100%" }}>
        <div
          className="absolute inset-0"
          style={{ transform: `translateX(${(pan / 100) * overflow * 100}%) scale(${edit.zoom})`, transition: "transform .2s ease-out" }}
        >
          {blurFit && <div className="absolute inset-0 bg-gradient-to-br from-[#2a2438] via-[#17130f] to-[#38241f]" />}
          <div className="absolute" style={box}>
            {media}
          </div>
        </div>
      </div>
      {showHook && (
        <div className="hook-in absolute inset-x-0 top-[5%] z-30 flex justify-center px-[6%]">
          <div
            className="border-[0.4cqw] border-ink bg-paper text-center text-ink"
            style={{
              fontFamily: "var(--font-display)",
              fontWeight: 800,
              fontSize: "4.6cqw",
              lineHeight: 1.1,
              padding: "1.4cqw 3cqw",
              borderRadius: "2.4cqw",
              boxShadow: "0.8cqw 0.8cqw 0 #17130f",
              transform: "rotate(-1.5deg)",
            }}
          >
            {edit.hookText}
          </div>
        </div>
      )}
      {edit.captionsEnabled && <CaptionOverlay words={words} t={t} style={style} preview={forceHook} />}
      {edit.progressBar && (
        <div className="absolute inset-x-0 bottom-0 z-30 h-[1.1cqw] bg-black/40">
          <div className="h-full bg-tomato" style={{ width: `${pct * 100}%` }} />
        </div>
      )}
    </div>
  );
}

/** Static card thumbnail (no player): shows a frame + caption sample */
export function ClipThumb({
  thumbnail,
  seed,
  edit,
  style,
  words,
  start,
  end,
  className = "",
  mediaAspect,
}: {
  mediaAspect?: number;
  thumbnail: string;
  seed: string;
  edit: ClipEdit;
  style: CaptionStyle;
  words: ClipWord[];
  start: number;
  end: number;
  className?: string;
}) {
  const live = words.filter((w) => !w.cut);
  const mid = live.length ? live[Math.min(live.length - 1, Math.floor(live.length * 0.35))].s + 0.05 : start;
  const hue = [...seed].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  return (
    <StageFrame
      className={className}
      edit={edit}
      style={style}
      words={words}
      t={mid}
      start={start}
      end={end}
      forceHook
      mediaAspect={mediaAspect}
      media={
        thumbnail ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={thumbnail}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="absolute inset-0" style={{ background: `linear-gradient(135deg, hsl(${hue} 85% 62%), hsl(${(hue + 60) % 360} 85% 55%))` }} />
        )
      }
    />
  );
}
