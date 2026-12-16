import type { CaptionStyle, ClipEdit, ClipWord } from "@/db/schema";
import { cutRanges } from "@/lib/captions";

/** Caption key -> family name + weight as installed from Google Fonts (see scripts/fetch-fonts.mjs). */
export const ASS_FONTS: Record<string, { family: string; weight: number }> = {
  anton: { family: "Anton", weight: 400 },
  bangers: { family: "Bangers", weight: 400 },
  montserrat: { family: "Montserrat", weight: 900 },
  poppins: { family: "Poppins", weight: 800 },
  permanent: { family: "Permanent Marker", weight: 400 },
  bebas: { family: "Bebas Neue", weight: 400 },
  oswald: { family: "Oswald", weight: 700 },
  playfair: { family: "Playfair Display", weight: 800 },
  pacifico: { family: "Pacifico", weight: 400 },
  lobster: { family: "Lobster", weight: 400 },
  rubikmono: { family: "Rubik Mono One", weight: 400 },
  archivo: { family: "Archivo Black", weight: 400 },
  luckiest: { family: "Luckiest Guy", weight: 400 },
  pixel: { family: "Press Start 2P", weight: 400 },
  caveat: { family: "Caveat", weight: 700 },
  inter: { family: "Inter", weight: 900 },
  hook: { family: "Bricolage Grotesque", weight: 800 },
};

type Rgba = { r: number; g: number; b: number; a: number };

function parseColor(c: string): Rgba {
  const s = c.trim();
  let m = s.match(/^#([0-9a-f]{3,8})$/i);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((x) => x + x).join("");
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: h.length >= 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 };
  }
  m = s.match(/^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,/]+([\d.]+))?\s*\)$/i);
  if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
  return { r: 255, g: 255, b: 255, a: 1 };
}
const hx = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0").toUpperCase();
/** `\1c`-style colour (BGR, no alpha) */
const bgr = (c: string | Rgba) => {
  const k = typeof c === "string" ? parseColor(c) : c;
  return `&H${hx(k.b)}${hx(k.g)}${hx(k.r)}&`;
};
/** alpha tag value: 00 opaque … FF transparent */
const alpha = (a: number) => `&H${hx((1 - a) * 255)}&`;
/** style-line colour (ABGR) */
const abgr = (c: string) => {
  const k = parseColor(c);
  return `&H${hx((1 - k.a) * 255)}${hx(k.b)}${hx(k.g)}${hx(k.r)}`;
};

function ts(sec: number) {
  const cs = Math.max(0, Math.round(sec * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
}

const esc = (t: string) => t.replace(/\\/g, "").replace(/\{/g, "(").replace(/\}/g, ")").replace(/\s+/g, " ");

/** ASS font size ≈ CSS px × this (libass sizes by line height, not em) */
const FS = 1.15;

export type AssInput = {
  words: ClipWord[];
  start: number;
  end: number;
  style: CaptionStyle;
  edit: ClipEdit;
  hookText: string;
  W: number;
  H: number;
};

/** Builds a complete .ass file: animated word captions, hook banner and progress bar, on the cut-adjusted timeline. */
export function buildAss(i: AssInput): { ass: string; duration: number } {
  const { W, H, style, edit } = i;
  const cuts = cutRanges(i.words, i.end).map((c) => ({ s: Math.max(c.s, i.start), e: Math.min(c.e, i.end) })).filter((c) => c.e > c.s);
  const shift = (t: number) => {
    let removed = 0;
    for (const c of cuts) {
      if (t >= c.e) removed += c.e - c.s;
      else if (t > c.s) removed += t - c.s;
    }
    return Math.max(0, t - i.start - removed);
  };
  const D = Math.max(0.1, i.end - i.start - cuts.reduce((a, c) => a + (c.e - c.s), 0));

  const font = ASS_FONTS[style.fontKey] ?? ASS_FONTS.anton;
  const fs = (style.size / 100) * W * FS;
  const bord = style.strokeWidth * 0.0008 * W;
  const hasBox = !!style.bgColor;
  const align = style.position === "top" ? 8 : style.position === "middle" ? 5 : 2;
  const marginV = Math.round(style.position === "top" ? H * 0.13 : H * 0.14);
  const strokeC = bgr(style.strokeColor);
  const live = i.words.filter((w) => !w.cut);
  const n = Math.max(1, style.wordsPerLine);
  const txt = (t: string) => esc(style.uppercase ? t.toUpperCase() : t);

  const ev: string[] = [];
  const line = (layer: number, a: number, b: number, styleName: string, text: string) =>
    ev.push(`Dialogue: ${layer},${ts(a)},${ts(b)},${styleName},,0,0,0,,${text}`);

  // ---- captions: one event per active word, whole group of words shown
  if (edit.captionsEnabled) {
    for (let idx = 0; idx < live.length; idx++) {
      const w = live[idx];
      const next = live[idx + 1];
      const a = Math.max(0, shift(w.s) - 0.02);
      const wEnd = shift(w.e);
      let b = next ? shift(next.s) : wEnd + 0.9;
      if (next && b - wEnd > 0.9) b = wEnd + 0.9; // editor hides captions 0.9s after the last word
      b = Math.min(D, Math.max(b, a + 0.05));
      if (a >= D) continue;
      const g = Math.floor(idx / n);
      const grp = live.slice(g * n, g * n + n);
      const dur = Math.round((b - a) * 1000);

      const whole =
        style.anim === "shake"
          ? "{\\t(0,60,\\frz2)\\t(60,120,\\frz-2)\\t(120,180,\\frz0)}"
          : style.anim === "slide"
            ? "{\\fad(120,0)}"
            : "";

      const runs = (layer0: "soft" | "glow" | null) =>
        grp
          .map((gw, k) => {
            const gi = g * n + k;
            const active = gi === idx;
            if (style.anim === "typewriter" && gi > idx) return "";
            const tags: string[] = [];
            if (layer0) {
              const c = layer0 === "glow" ? bgr(style.activeColor) : "&H000000&";
              tags.push(`\\1c${c}\\3c${c}\\bord${(layer0 === "glow" ? 0.012 : 0.006) * W}\\blur${(layer0 === "glow" ? 0.02 : 0.014) * W}\\1a${alpha(layer0 === "glow" ? 0.8 : 0.65)}\\3a${alpha(layer0 === "glow" ? 0.8 : 0.65)}`);
              if (layer0 === "soft") tags.push(`\\yshad${0.004 * W}`);
            } else {
              tags.push(`\\1c${bgr(active ? style.activeColor : style.color)}`);
              if (active && style.activeBg) tags.push(`\\3c${bgr(style.activeBg)}\\bord${fs * 0.2}\\3a&H00&`);
              else tags.push(`\\3c${hasBox ? bgr(style.bgColor) : strokeC}\\bord${hasBox ? fs * 0.25 : bord}`);
              if (active && style.anim === "pop") tags.push("\\fscx80\\fscy80\\t(0,90,\\fscx118\\fscy118)\\t(90,180,\\fscx100\\fscy100)");
              else if (active && style.anim === "bounce") tags.push("\\fscx85\\fscy85\\t(0,100,\\fscx128\\fscy128)\\t(100,200,\\fscx100\\fscy100)");
              else if (active && style.anim === "karaoke") tags.push("\\fscx100\\fscy100");
              else tags.push("\\fscx100\\fscy100");
              if (!hasBox && style.shadow === "hard") tags.push(`\\shad${0.004 * W}\\4c&H000000&\\4a&H1A&`);
              else tags.push("\\shad0");
            }
            return `{${tags.join("")}}${txt(gw.t)}`;
          })
          .filter(Boolean)
          .join(" ");

      if (!hasBox && (style.shadow === "soft" || style.shadow === "glow")) line(0, a, b, "Cap", `${whole}${runs(style.shadow)}`);
      line(1, a, b, "Cap", `${whole}${runs(null)}`);
      void dur;
    }
  }

  // ---- hook banner (first 3.5 s)
  if (edit.hookEnabled && i.hookText.trim()) {
    const hb = Math.min(3.5, D);
    const pad = 0.02 * W;
    const pos = `\\an8\\pos(${Math.round(W / 2)},${Math.round(H * 0.05)})\\frz1.5\\fad(150,200)`;
    const t = esc(i.hookText.trim());
    line(3, 0, hb, "Hook", `{${pos}\\1a&HFF&\\3c${bgr("#17130f")}\\bord${pad + 0.004 * W}\\shad${0.008 * W}\\4c${bgr("#17130f")}}${t}`);
    line(4, 0, hb, "Hook", `{${pos}\\1c${bgr("#17130f")}\\3c${bgr("#fbf7f0")}\\bord${pad}\\shad0}${t}`);
  }

  // ---- progress bar
  if (edit.progressBar) {
    const h = Math.max(4, Math.round(0.011 * W));
    const rect = `m 0 0 l ${W} 0 ${W} ${h} 0 ${h}`;
    const base = `\\an7\\pos(0,${H - h})\\p1\\bord0\\shad0`;
    line(8, 0, D, "Bar", `{${base}\\1c&H000000&\\1a&H99&}${rect}`);
    line(9, 0, D, "Bar", `{${base}\\1c${bgr("#ff5a36")}\\clip(0,${H - h},0,${H})\\t(0,${Math.round(D * 1000)},\\clip(0,${H - h},${W},${H}))}${rect}`);
  }

  const hookFont = ASS_FONTS.hook;
  const ass = `[Script Info]
ScriptType: v4.00+
PlayResX: ${W}
PlayResY: ${H}
WrapStyle: 0
ScaledBorderAndShadow: yes
YCbCr Matrix: None

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,${font.family},${fs.toFixed(1)},${abgr(style.color)},${abgr(style.color)},${hasBox ? abgr(style.bgColor) : abgr(style.strokeColor)},&H00000000,${font.weight > 500 ? font.weight : 0},0,0,0,100,100,${(fs * 0.01).toFixed(2)},0,${hasBox ? 3 : 1},${hasBox ? (fs * 0.25).toFixed(1) : bord.toFixed(1)},0,${align},${Math.round(W * 0.04)},${Math.round(W * 0.04)},${marginV},1
Style: Hook,${hookFont.family},${((4.6 / 100) * W * FS).toFixed(1)},&H00000000,&H00000000,&H00FFFFFF,&H00000000,${hookFont.weight},0,0,0,100,100,0,0,3,0,0,8,${Math.round(W * 0.06)},${Math.round(W * 0.06)},0,1
Style: Bar,Arial,20,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${ev.join("\n")}
`;
  return { ass, duration: D };
}
