import type { CaptionStyle, ClipEdit, ClipWord } from "@/db/schema";

export type { CaptionStyle, ClipEdit, ClipWord };

/** font key -> css font-family variable (declared in fonts.ts via next/font) */
export const CAPTION_FONTS: { key: string; label: string; css: string; vibe: string }[] = [
  { key: "anton", label: "Anton", css: "var(--f-anton), Impact, sans-serif", vibe: "Bold condensed" },
  { key: "bangers", label: "Bangers", css: "var(--f-bangers), Impact, sans-serif", vibe: "Comic punch" },
  { key: "montserrat", label: "Montserrat Black", css: "var(--f-montserrat), sans-serif", vibe: "Clean heavy" },
  { key: "poppins", label: "Poppins", css: "var(--f-poppins), sans-serif", vibe: "Friendly geometric" },
  { key: "permanent", label: "Permanent Marker", css: "var(--f-permanent), cursive", vibe: "Hand marker" },
  { key: "bebas", label: "Bebas Neue", css: "var(--f-bebas), Impact, sans-serif", vibe: "Poster caps" },
  { key: "oswald", label: "Oswald", css: "var(--f-oswald), sans-serif", vibe: "News bold" },
  { key: "playfair", label: "Playfair Display", css: "var(--f-playfair), serif", vibe: "Editorial serif" },
  { key: "pacifico", label: "Pacifico", css: "var(--f-pacifico), cursive", vibe: "Surf script" },
  { key: "lobster", label: "Lobster", css: "var(--f-lobster), cursive", vibe: "Retro script" },
  { key: "rubikmono", label: "Rubik Mono One", css: "var(--f-rubikmono), sans-serif", vibe: "Chunky mono" },
  { key: "archivo", label: "Archivo Black", css: "var(--f-archivo), sans-serif", vibe: "Grotesk slam" },
  { key: "luckiest", label: "Luckiest Guy", css: "var(--f-luckiest), sans-serif", vibe: "Cartoon" },
  { key: "pixel", label: "Press Start 2P", css: "var(--f-pixel), monospace", vibe: "8-bit" },
  { key: "caveat", label: "Caveat", css: "var(--f-caveat), cursive", vibe: "Handwritten" },
  { key: "inter", label: "Inter Black", css: "var(--f-inter), sans-serif", vibe: "Neutral UI" },
];

export const fontCss = (key: string) =>
  CAPTION_FONTS.find((f) => f.key === key)?.css ?? CAPTION_FONTS[0].css;

const base: CaptionStyle = {
  fontKey: "anton",
  size: 9,
  color: "#FFFFFF",
  activeColor: "#FFD23F",
  activeBg: "",
  strokeColor: "#000000",
  strokeWidth: 4,
  bgColor: "",
  uppercase: true,
  position: "bottom",
  anim: "pop",
  wordsPerLine: 3,
  shadow: "hard",
};

export const PRESETS: { id: string; name: string; style: CaptionStyle }[] = [
  { id: "classic", name: "Classic Hormozi", style: { ...base } },
  {
    id: "mrbeast",
    name: "Beast Mode",
    style: { ...base, fontKey: "luckiest", color: "#FFFFFF", activeColor: "#7CFF6B", strokeWidth: 6, anim: "bounce", wordsPerLine: 2, size: 10 },
  },
  {
    id: "karaoke",
    name: "Karaoke Pill",
    style: { ...base, fontKey: "montserrat", activeBg: "#FF5A36", activeColor: "#FFFFFF", strokeWidth: 0, shadow: "soft", anim: "karaoke", wordsPerLine: 4, size: 6.5 },
  },
  {
    id: "editorial",
    name: "Editorial",
    style: { ...base, fontKey: "playfair", uppercase: false, color: "#FFF8EC", activeColor: "#FFB8D1", strokeWidth: 0, shadow: "soft", anim: "slide", wordsPerLine: 4, size: 7, position: "middle" },
  },
  {
    id: "comic",
    name: "Comic Pow",
    style: { ...base, fontKey: "bangers", color: "#FFE14D", activeColor: "#FFFFFF", strokeColor: "#D7263D", strokeWidth: 6, anim: "shake", wordsPerLine: 2, size: 11 },
  },
  {
    id: "minimal",
    name: "Quiet Luxury",
    style: { ...base, fontKey: "inter", uppercase: false, color: "#FFFFFF", activeColor: "#FFFFFF", strokeWidth: 0, bgColor: "rgba(20,17,15,0.72)", shadow: "none", anim: "none", wordsPerLine: 5, size: 5.5 },
  },
  {
    id: "retro",
    name: "Retro Diner",
    style: { ...base, fontKey: "lobster", uppercase: false, color: "#FFF1D6", activeColor: "#FF8A5B", strokeColor: "#3A1C71", strokeWidth: 5, anim: "pop", wordsPerLine: 3, size: 9.5 },
  },
  {
    id: "marker",
    name: "Sharpie",
    style: { ...base, fontKey: "permanent", color: "#FFFFFF", activeColor: "#5BE3FF", strokeColor: "#0B1B3F", strokeWidth: 5, anim: "pop", wordsPerLine: 3, size: 8, position: "middle" },
  },
  {
    id: "news",
    name: "Breaking News",
    style: { ...base, fontKey: "oswald", color: "#FFFFFF", activeColor: "#FFD23F", bgColor: "#C1121F", strokeWidth: 0, shadow: "none", anim: "typewriter", wordsPerLine: 5, size: 6.2 },
  },
  {
    id: "poster",
    name: "Poster Bold",
    style: { ...base, fontKey: "bebas", color: "#F4EFE6", activeColor: "#FF5A36", strokeWidth: 0, shadow: "hard", anim: "slide", wordsPerLine: 2, size: 13 },
  },
  {
    id: "pixel",
    name: "Arcade",
    style: { ...base, fontKey: "pixel", uppercase: true, color: "#FFFFFF", activeColor: "#00E0A4", strokeColor: "#1B0B4B", strokeWidth: 4, anim: "bounce", wordsPerLine: 2, size: 5 },
  },
  {
    id: "script",
    name: "Surf Script",
    style: { ...base, fontKey: "pacifico", uppercase: false, color: "#FFFFFF", activeColor: "#FFD23F", strokeColor: "#0E6BA8", strokeWidth: 5, anim: "pop", wordsPerLine: 3, size: 8.5 },
  },
  {
    id: "mono",
    name: "Chunk Mono",
    style: { ...base, fontKey: "rubikmono", color: "#14110F", activeColor: "#14110F", activeBg: "#FFD23F", bgColor: "#F4EFE6", strokeWidth: 0, shadow: "none", anim: "karaoke", wordsPerLine: 3, size: 5.2 },
  },
  {
    id: "hand",
    name: "Diary",
    style: { ...base, fontKey: "caveat", uppercase: false, color: "#FFFFFF", activeColor: "#FFB8D1", strokeColor: "#000000", strokeWidth: 3, shadow: "soft", anim: "typewriter", wordsPerLine: 4, size: 10, position: "middle" },
  },
  {
    id: "slam",
    name: "Archivo Slam",
    style: { ...base, fontKey: "archivo", color: "#FFFFFF", activeColor: "#B8F2C8", strokeColor: "#14110F", strokeWidth: 6, anim: "pop", wordsPerLine: 2, size: 9 },
  },
  {
    id: "glow",
    name: "Dream Glow",
    style: { ...base, fontKey: "poppins", uppercase: false, color: "#FFFFFF", activeColor: "#FFC4E1", strokeWidth: 0, shadow: "glow", anim: "pop", wordsPerLine: 3, size: 7.5 },
  },
];

export const BACKGROUNDS: { key: string; label: string }[] = [
  { key: "none", label: "Full frame" },
  { key: "gradient", label: "Liquid gradient" },
  { key: "checker", label: "Checker run" },
  { key: "stripes", label: "Candy stripes" },
  { key: "dots", label: "Dot rain" },
  { key: "waves", label: "Soft waves" },
];

export const DEFAULT_EDIT: ClipEdit = {
  aspect: "9:16",
  zoom: 1,
  panX: 0,
  background: "none",
  hookEnabled: true,
  hookText: "",
  progressBar: true,
  captionsEnabled: true,
  presetId: "classic",
};

export const STAGE_ASPECT: Record<ClipEdit["aspect"], number> = { "9:16": 9 / 16, "1:1": 1, "16:9": 16 / 9 };

/**
 * Framing maths shared by the preview and the MP4 renderer, so they always agree.
 * `panX` (-100..100) is a fraction of the *overflow*: 0 = centred, +100 = left edge of the video
 * touches the left of the frame, -100 = right edge touches the right. It always reaches the edges,
 * however wide the source is.
 */
export function frameGeometry(edit: Pick<ClipEdit, "aspect" | "background" | "zoom" | "fit">, mediaAspect: number) {
  const split = edit.background !== "none" && edit.aspect !== "16:9";
  const regionAspect = STAGE_ASPECT[edit.aspect] / (split ? 0.56 : 1);
  const cover = mediaAspect / regionAspect;
  const blurFit = edit.fit === "blur" && cover < 1;
  const m = Math.max(1, cover); // video width, in frame widths, once it covers the frame (zoom 1)
  const overflow = Math.max(0, (m * edit.zoom - 1) / 2); // how far (in frame widths) the video can slide each way
  return { split, regionAspect, cover, m, overflow, blurFit };
}

export const ASPECTS: Record<ClipEdit["aspect"], string> = {
  "9:16": "9 / 16",
  "1:1": "1 / 1",
  "16:9": "16 / 9",
};

/** Cut ranges (source seconds) derived from consecutive cut words */
export function cutRanges(words: ClipWord[], clipEnd: number): { s: number; e: number }[] {
  const out: { s: number; e: number }[] = [];
  let cur: { s: number; e: number } | null = null;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w.cut) {
      const next = words[i + 1]?.s ?? clipEnd;
      const end = Math.max(w.e, Math.min(next, w.e + 0.4));
      if (cur) cur.e = end;
      else cur = { s: w.s, e: end };
    } else if (cur) {
      out.push(cur);
      cur = null;
    }
  }
  if (cur) out.push(cur);
  return out;
}

export function effectiveDuration(start: number, end: number, words: ClipWord[]) {
  const cuts = cutRanges(words, end);
  return Math.max(0, end - start - cuts.reduce((a, c) => a + (c.e - c.s), 0));
}

export const FILLERS = new Set([
  "um", "uh", "uhm", "umm", "er", "erm", "ah", "hmm", "like", "basically", "literally", "actually", "you know", "kinda", "sorta", "so", "right",
]);
const HARD_FILLERS = new Set(["um", "uh", "uhm", "umm", "er", "erm", "ah", "hmm", "mm"]);
const SOFT_FILLERS = new Set(["like", "basically", "literally", "actually", "kinda", "sorta"]);

export const normWord = (t: string) => t.toLowerCase().replace(/[^a-z']/g, "");
export const isFiller = (t: string, soft = true) => {
  const n = normWord(t);
  return HARD_FILLERS.has(n) || (soft && SOFT_FILLERS.has(n));
};

export function fmtTime(sec: number) {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r.toFixed(1).padStart(4, "0")}`;
}

export function fmtDur(sec: number) {
  const s = Math.round(sec);
  const m = Math.floor(s / 60);
  return m > 0 ? `${m}m ${String(s % 60).padStart(2, "0")}s` : `${s}s`;
}

function srtTime(sec: number, comma: boolean) {
  const ms = Math.round(sec * 1000);
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  const p = (n: number, l = 2) => String(n).padStart(l, "0");
  return `${p(h)}:${p(m)}:${p(s)}${comma ? "," : "."}${p(r, 3)}`;
}

/** Build SRT / VTT with times relative to clip start, cuts removed from the timeline */
export function buildSubtitles(words: ClipWord[], start: number, end: number, style: CaptionStyle, format: "srt" | "vtt") {
  const cuts = cutRanges(words, end);
  const shift = (t: number) => {
    let removed = 0;
    for (const c of cuts) {
      if (t >= c.e) removed += c.e - c.s;
      else if (t > c.s) removed += t - c.s;
    }
    return Math.max(0, t - start - removed);
  };
  const live = words.filter((w) => !w.cut);
  const lines: string[] = [];
  const n = Math.max(1, style.wordsPerLine);
  let idx = 1;
  for (let i = 0; i < live.length; i += n) {
    const grp = live.slice(i, i + n);
    const text = grp.map((w) => (style.uppercase ? w.t.toUpperCase() : w.t)).join(" ");
    const a = shift(grp[0].s);
    const b = shift(grp[grp.length - 1].e);
    lines.push(`${idx++}\n${srtTime(a, format === "srt")} --> ${srtTime(Math.max(b, a + 0.2), format === "srt")}\n${text}\n`);
  }
  return (format === "vtt" ? "WEBVTT\n\n" : "") + lines.join("\n");
}
