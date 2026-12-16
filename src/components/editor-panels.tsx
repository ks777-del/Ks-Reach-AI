"use client";

import { Check, Copy, Crosshair, MonitorPlay, Eraser, Loader2, RotateCcw, Save, Scissors, Send, Sparkles, Trash2, Type, Wand2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  BACKGROUNDS, CAPTION_FONTS, PRESETS, fontCss, isFiller, type CaptionStyle, type ClipEdit, type ClipWord,
} from "@/lib/captions";
import { PLATFORMS, PlatformBadge, type PlatformKey } from "./platforms";
import { api, toast, useApi } from "./ui";

const PALETTE = ["#FFFFFF", "#17130F", "#FFD23F", "#FF5A36", "#7CFF6B", "#5BE3FF", "#FFB3D1", "#C9B8FF", "#3446FF", "#A8E6C3", "#E5484D", "#FF8A5B"];
const hex = (v: string) => (/^#[0-9a-f]{6}$/i.test(v) ? v : "#17130f");

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-5">
      <div className="label mb-2">{title}</div>
      {children}
    </div>
  );
}

function ColorField({ label, value, onChange, none }: { label: string; value: string; onChange: (v: string) => void; none?: boolean }) {
  return (
    <div className="mb-3">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-sm font-bold">{label}</span>
        <span className="font-mono text-[10px] opacity-60">{value || "none"}</span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {none && (
          <button onClick={() => onChange("")} title="None" className={`grid h-6 w-6 place-items-center rounded-full border-2 text-[10px] ${!value ? "border-ink bg-butter" : "border-ink/30"}`}>∅</button>
        )}
        {PALETTE.map((c) => (
          <button
            key={c}
            aria-label={c}
            onClick={() => onChange(c)}
            className={`h-6 w-6 rounded-full border-2 transition-transform hover:scale-125 ${value.toLowerCase() === c.toLowerCase() ? "scale-110 border-ink ring-2 ring-butter" : "border-ink/40"}`}
            style={{ background: c }}
          />
        ))}
        <label className="relative h-6 w-6 cursor-pointer overflow-hidden rounded-full border-2 border-ink" style={{ background: "conic-gradient(red,yellow,lime,cyan,blue,magenta,red)" }}>
          <input type="color" value={hex(value)} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
        </label>
      </div>
    </div>
  );
}

function Slider({ label, value, min, max, step, onChange, unit = "" }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; unit?: string }) {
  return (
    <div className="mb-3">
      <div className="mb-1 flex justify-between text-sm font-bold"><span>{label}</span><span className="font-mono text-xs opacity-60">{value}{unit}</span></div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[#FF5A36]" />
    </div>
  );
}

function Seg<T extends string | number>({ value, options, onChange }: { value: T; options: { v: T; l: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={String(o.v)} onClick={() => onChange(o.v)} className={`chip !px-3 !py-1.5 ${value === o.v ? "!bg-ink !text-cream" : "hover:bg-butter"}`}>{o.l}</button>
      ))}
    </div>
  );
}

function Tile({ style, name, active, onClick, onDelete }: { style: CaptionStyle; name: string; active: boolean; onClick: () => void; onDelete?: () => void }) {
  return (
    <div className="relative">
      <button
        onClick={onClick}
        className={`group relative flex h-24 w-full flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-ink bg-gradient-to-br from-ink2 to-ink transition-all hover:-translate-y-0.5 ${active ? "ring-4 ring-tomato" : ""}`}
      >
        <div
          className="px-2 text-center leading-none"
          style={{
            fontFamily: fontCss(style.fontKey),
            fontSize: Math.min(26, Math.max(14, style.size * 2.2)),
            textTransform: style.uppercase ? "uppercase" : "none",
            color: style.color,
            WebkitTextStroke: style.strokeWidth ? `${Math.min(2.5, style.strokeWidth * 0.4)}px ${style.strokeColor}` : undefined,
            paintOrder: "stroke fill",
            background: style.bgColor || undefined,
            padding: style.bgColor ? "4px 8px" : undefined,
            borderRadius: 6,
            textShadow: style.shadow === "hard" ? "2px 2px 0 #000" : style.shadow === "glow" ? `0 0 10px ${style.activeColor}` : style.shadow === "soft" ? "0 2px 6px rgba(0,0,0,.6)" : undefined,
          }}
        >
          Make it{" "}
          <span style={{ color: style.activeColor, background: style.activeBg || undefined, borderRadius: 5, padding: style.activeBg ? "0 4px" : undefined }}>viral</span>
        </div>
        <span className="absolute bottom-1 font-mono text-[9px] uppercase text-cream/70">{name}</span>
        {active && <Check size={14} className="absolute right-1.5 top-1.5 rounded-full bg-tomato p-0.5 text-white" />}
      </button>
      {onDelete && (
        <button onClick={onDelete} aria-label="Delete preset" className="absolute left-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-paper text-ink hover:bg-pink"><Trash2 size={10} /></button>
      )}
    </div>
  );
}

export function CaptionsPanel({ style, presetId, onStyle }: { style: CaptionStyle; presetId: string; onStyle: (s: CaptionStyle, presetId: string) => void }) {
  const { data: brand, reload } = useApi<{ id: string; name: string; style: CaptionStyle }[]>("/api/presets");
  const [name, setName] = useState("");
  const set = (p: Partial<CaptionStyle>) => onStyle({ ...style, ...p }, "custom");
  return (
    <div>
      {!!brand?.length && (
        <Section title="Your brand kit">
          <div className="grid grid-cols-2 gap-2.5">
            {brand.map((b) => (
              <Tile key={b.id} style={b.style} name={b.name} active={presetId === `brand:${b.id}`} onClick={() => onStyle(b.style, `brand:${b.id}`)}
                onDelete={async () => { await api(`/api/presets/${b.id}`, "DELETE"); reload(); }} />
            ))}
          </div>
        </Section>
      )}
      <Section title={`Caption styles · ${PRESETS.length}`}>
        <div className="grid grid-cols-2 gap-2.5">
          {PRESETS.map((p) => <Tile key={p.id} style={p.style} name={p.name} active={presetId === p.id} onClick={() => onStyle(p.style, p.id)} />)}
        </div>
      </Section>

      <Section title={`Font · ${CAPTION_FONTS.length}`}>
        <div className="grid grid-cols-2 gap-1.5">
          {CAPTION_FONTS.map((f) => (
            <button key={f.key} onClick={() => set({ fontKey: f.key })} className={`rounded-xl border-2 px-2 py-2 text-left transition-all hover:bg-butter ${style.fontKey === f.key ? "border-ink bg-butter shadow-[2px_2px_0_#17130f]" : "border-ink/25"}`}>
              <div className="truncate text-lg leading-tight" style={{ fontFamily: f.css }}>{f.label}</div>
              <div className="font-mono text-[9px] uppercase opacity-60">{f.vibe}</div>
            </button>
          ))}
        </div>
      </Section>

      <Section title="Colors">
        <ColorField label="Text" value={style.color} onChange={(v) => set({ color: v })} />
        <ColorField label="Active word" value={style.activeColor} onChange={(v) => set({ activeColor: v })} />
        <ColorField label="Active word pill" value={style.activeBg} onChange={(v) => set({ activeBg: v })} none />
        <ColorField label="Outline" value={style.strokeColor} onChange={(v) => set({ strokeColor: v })} />
        <ColorField label="Line box" value={style.bgColor} onChange={(v) => set({ bgColor: v })} none />
      </Section>

      <Section title="Typography">
        <Slider label="Size" value={style.size} min={3} max={16} step={0.5} onChange={(v) => set({ size: v })} />
        <Slider label="Outline width" value={style.strokeWidth} min={0} max={10} step={1} onChange={(v) => set({ strokeWidth: v })} />
        <Slider label="Words per line" value={style.wordsPerLine} min={1} max={7} step={1} onChange={(v) => set({ wordsPerLine: v })} />
        <div className="mb-3 flex items-center justify-between text-sm font-bold">
          UPPERCASE
          <button onClick={() => set({ uppercase: !style.uppercase })} className={`h-7 w-12 rounded-full border-2 border-ink p-0.5 transition-colors ${style.uppercase ? "bg-tomato" : "bg-cream"}`} aria-pressed={style.uppercase}>
            <span className={`block h-5 w-5 rounded-full border-2 border-ink bg-paper transition-transform ${style.uppercase ? "translate-x-5" : ""}`} />
          </button>
        </div>
      </Section>
      <Section title="Position">
        <Seg value={style.position} onChange={(v) => set({ position: v })} options={[{ v: "top", l: "Top" }, { v: "middle", l: "Middle" }, { v: "bottom", l: "Bottom" }]} />
      </Section>
      <Section title="Animation">
        <Seg value={style.anim} onChange={(v) => set({ anim: v })} options={[
          { v: "none", l: "None" }, { v: "pop", l: "Pop" }, { v: "bounce", l: "Bounce" }, { v: "karaoke", l: "Karaoke" }, { v: "typewriter", l: "Typewriter" }, { v: "shake", l: "Shake" }, { v: "slide", l: "Slide" },
        ]} />
      </Section>
      <Section title="Shadow">
        <Seg value={style.shadow} onChange={(v) => set({ shadow: v })} options={[{ v: "none", l: "None" }, { v: "soft", l: "Soft" }, { v: "hard", l: "Hard" }, { v: "glow", l: "Glow" }]} />
      </Section>
      <Section title="Save to brand kit">
        <div className="flex gap-2">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Preset name" />
          <button className="btn btn-sm" onClick={async () => {
            if (!name.trim()) return toast("Name your preset", "err");
            await api("/api/presets", "POST", { name, style });
            setName(""); reload(); toast("Saved to your brand kit");
          }}><Save size={14} /> Save</button>
        </div>
      </Section>
    </div>
  );
}

export function TranscriptPanel({
  words, t, start, end, onWords, onSeek,
}: { words: ClipWord[]; t: number; start: number; end: number; onWords: (w: ClipWord[]) => void; onSeek: (t: number) => void }) {
  const [mode, setMode] = useState<"cut" | "seek" | "edit">("cut");
  const [script, setScript] = useState("");
  const inRange = useMemo(() => words.map((w, i) => ({ w, i })).filter(({ w }) => w.e > start && w.s < end), [words, start, end]);
  let active = -1;
  for (const { w, i } of inRange) if (w.s <= t + 0.02) active = i;
  const fillers = inRange.filter(({ w }) => !w.cut && isFiller(w.t)).length;
  const cutCount = inRange.filter(({ w }) => w.cut).length;

  const sync = () => {
    const toks = script.split(/\s+/).filter(Boolean);
    if (toks.length < 2) return toast("Paste at least a sentence", "err");
    const total = toks.reduce((a, x) => a + x.length + 1, 0);
    const span = end - start - 0.6;
    let cur = start + 0.3;
    onWords(toks.map((x) => {
      const d = (span * (x.length + 1)) / total;
      const w = { t: x, s: +cur.toFixed(2), e: +(cur + d).toFixed(2) };
      cur += d;
      return w;
    }));
    toast("Script synced across the clip");
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {([["cut", "Cut words", Scissors], ["seek", "Jump to", RotateCcw], ["edit", "Edit text", Type]] as const).map(([m, l, Icon]) => (
          <button key={m} onClick={() => setMode(m)} className={`chip !px-3 !py-1.5 ${mode === m ? "!bg-ink !text-cream" : "hover:bg-butter"}`}><Icon size={12} /> {l}</button>
        ))}
      </div>
      <div className="mb-3 flex flex-wrap gap-2">
        <button className="btn btn-sm btn-tomato" disabled={!fillers}
          onClick={() => { onWords(words.map((w) => (w.e > start && w.s < end && isFiller(w.t) ? { ...w, cut: true } : w))); toast(`Removed ${fillers} filler words`); }}>
          <Eraser size={13} /> Remove fillers ({fillers})
        </button>
        <button className="btn btn-sm btn-ghost" disabled={!cutCount} onClick={() => onWords(words.map((w) => ({ ...w, cut: false })))}><RotateCcw size={13} /> Restore all ({cutCount})</button>
      </div>
      <p className="mb-3 text-xs opacity-70">
        {mode === "cut" ? "Click any word to cut it out of the video — playback and exports skip it." : mode === "seek" ? "Click a word to jump the playhead there." : "Fix typos and brand names. Captions update live."}
      </p>
      <div className="scroll-thin max-h-[46vh] overflow-auto rounded-2xl border-2 border-ink bg-cream p-3 leading-8">
        {!inRange.length && <div className="text-sm opacity-60">No transcript in this range yet. Paste a script below to generate synced captions.</div>}
        {inRange.map(({ w, i }) =>
          mode === "edit" ? (
            <input key={i} value={w.t} size={Math.max(2, w.t.length)} onChange={(e) => onWords(words.map((x, k) => (k === i ? { ...x, t: e.target.value } : x)))}
              className="mx-0.5 rounded-md border border-ink/30 bg-paper px-1 text-sm outline-none focus:border-ink" />
          ) : (
            <button
              key={i}
              onClick={() => (mode === "cut" ? onWords(words.map((x, k) => (k === i ? { ...x, cut: !x.cut } : x))) : onSeek(w.s))}
              className={`mx-0.5 rounded-md px-1 text-sm transition-colors ${w.cut ? "bg-tomato/20 text-ink/50 line-through" : i === active ? "bg-butter font-bold ring-2 ring-ink" : "hover:bg-butter/60"} ${!w.cut && isFiller(w.t) ? "underline decoration-tomato decoration-wavy" : ""}`}
            >
              {w.t}
            </button>
          ),
        )}
      </div>
      <div className="mt-5">
        <div className="label mb-1.5">Paste a script → auto-sync</div>
        <textarea className="input min-h-24" value={script} onChange={(e) => setScript(e.target.value)} placeholder="Paste or type exactly what's said in this clip. We'll time it across the clip." />
        <button className="btn btn-sm mt-2" onClick={sync}><Wand2 size={13} /> Sync script</button>
      </div>
    </div>
  );
}

export function LayoutPanel({ clipId, edit, onEdit }: { clipId: string; edit: ClipEdit; onEdit: (p: Partial<ClipEdit>) => void }) {
  const [busy, setBusy] = useState<"" | "center" | "remake">("");
  const [note, setNote] = useState("");
  const autoCenter = async () => {
    setBusy("center");
    setNote("");
    try {
      const r = await fetch(`/api/clips/${clipId}/autocenter`, { method: "POST" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Failed");
      if (d.done) {
        onEdit({ panX: d.panX });
        setNote(d.panX === 0 ? "Nothing off-centre found, so the clip stays centred." : "Re-framed on the speaker.");
      } else setNote("Analysing in the background, reload in a moment to see the result.");
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Failed");
    }
    setBusy("");
  };
  const remake = async () => {
    setBusy("remake");
    setNote("");
    try {
      const r = await fetch(`/api/clips/${clipId}/remake`, { method: "POST" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Failed");
      window.location.href = `/app/clips/${d.id}`;
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Failed");
      setBusy("");
    }
  };
  const Toggle = ({ label, on, set }: { label: string; on: boolean; set: (v: boolean) => void }) => (
    <div className="mb-3 flex items-center justify-between text-sm font-bold">
      {label}
      <button onClick={() => set(!on)} aria-pressed={on} className={`h-7 w-12 rounded-full border-2 border-ink p-0.5 transition-colors ${on ? "bg-tomato" : "bg-cream"}`}>
        <span className={`block h-5 w-5 rounded-full border-2 border-ink bg-paper transition-transform ${on ? "translate-x-5" : ""}`} />
      </button>
    </div>
  );
  return (
    <div>
      <Section title="Aspect ratio">
        <div className="grid grid-cols-3 gap-2">
          {(["9:16", "1:1", "16:9"] as const).map((a) => (
            <button key={a} onClick={() => onEdit({ aspect: a })} className={`rounded-2xl border-2 border-ink p-3 text-center transition-all hover:-translate-y-0.5 ${edit.aspect === a ? "bg-butter shadow-[3px_3px_0_#17130f]" : "bg-paper"}`}>
              <div className="mx-auto mb-1.5 border-2 border-ink bg-cream" style={{ width: a === "16:9" ? 40 : a === "1:1" ? 28 : 22, height: a === "16:9" ? 22 : a === "1:1" ? 28 : 38 }} />
              <div className="font-mono text-xs font-bold">{a}</div>
              <div className="text-[10px] opacity-60">{a === "9:16" ? "Reels · TikTok · Shorts" : a === "1:1" ? "Feed posts" : "YouTube · X"}</div>
            </button>
          ))}
        </div>
      </Section>
      <Section title="Reframe">
        <Slider label="Zoom" value={edit.zoom} min={1} max={2.2} step={0.05} onChange={(v) => onEdit({ zoom: v })} unit="×" />
        <Slider label="Pan left / right" value={edit.panX} min={-100} max={100} step={1} onChange={(v) => onEdit({ panX: v })} unit="%" />
        <div className="flex flex-wrap gap-2">
          <button className="chip hover:bg-butter" disabled={!!busy} onClick={autoCenter}>{busy === "center" ? <Loader2 size={11} className="animate-spin" /> : <Crosshair size={11} />} Auto-center on speaker</button>
          <button className="chip hover:bg-butter" onClick={() => onEdit({ zoom: 1, panX: 0 })}><RotateCcw size={11} /> Reset framing</button>
        </div>
        {note && <p className="mt-2 text-xs opacity-70">{note}</p>}
      </Section>
      {edit.aspect !== "16:9" && (
        <Section title="Landscape version">
          <button className="btn btn-sm" disabled={!!busy} onClick={remake}>{busy === "remake" ? <Loader2 size={13} className="animate-spin" /> : <MonitorPlay size={13} />} Remake as 16:9</button>
          <p className="mt-2 text-xs opacity-60">Makes a separate 16:9 copy (YouTube, X, LinkedIn) with captions resized; this clip stays as it is.</p>
        </Section>
      )}
      <Section title="Split-screen background">
        <div className="grid grid-cols-3 gap-2">
          {BACKGROUNDS.map((b) => (
            <button key={b.key} onClick={() => onEdit({ background: b.key })} className={`overflow-hidden rounded-xl border-2 border-ink text-center transition-all hover:-translate-y-0.5 ${edit.background === b.key ? "ring-4 ring-tomato" : ""}`}>
              <div className={`h-12 ${b.key === "none" ? "bg-ink2" : `bgfx-${b.key}`}`} />
              <div className="bg-paper px-1 py-1 text-[11px] font-bold">{b.label}</div>
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs opacity-60">Keeps viewers watching with a looping visual under your video (9:16 and 1:1).</p>
      </Section>
      <Section title="Overlays">
        <Toggle label="Subtitles" on={edit.captionsEnabled} set={(v) => onEdit({ captionsEnabled: v })} />
        <Toggle label="Hook banner (first 3s)" on={edit.hookEnabled} set={(v) => onEdit({ hookEnabled: v })} />
        <input className="input mb-3" value={edit.hookText} onChange={(e) => onEdit({ hookText: e.target.value })} placeholder="Hook text, e.g. “Nobody tells you this”" />
        <Toggle label="Progress bar" on={edit.progressBar} set={(v) => onEdit({ progressBar: v })} />
      </Section>
    </div>
  );
}

type Copy = { titles: string[]; hooks: string[]; captions: Record<string, string> };

export function AiPanel({
  clipId, title, hashtags, reason, breakdown, score, words, onTitle, onHook, onTags,
}: {
  clipId: string; title: string; hashtags: string[]; reason: string; score: number;
  breakdown: { hook: number; pacing: number; engagement: number; emotion: number }; words: ClipWord[];
  onTitle: (t: string) => void; onHook: (t: string) => void; onTags: (t: string[]) => void;
}) {
  const [copy, setCopy] = useState<Copy | null>(null);
  const [tag, setTag] = useState("");
  const textKey = words.filter((w) => !w.cut).length;
  useEffect(() => {
    const id = setTimeout(() => {
      fetch(`/api/clips/${clipId}/copy`).then((r) => r.json()).then(setCopy).catch(() => {});
    }, 800);
    return () => clearTimeout(id);
  }, [clipId, title, textKey]);
  const rows: [string, number][] = [["Hook strength", breakdown.hook], ["Pacing", breakdown.pacing], ["Engagement", breakdown.engagement], ["Emotion", breakdown.emotion]];
  return (
    <div>
      <div className="mb-5 rounded-2xl border-2 border-ink bg-mint p-4">
        <div className="flex items-center justify-between">
          <div className="display text-xl font-extrabold">Viral score {score}</div>
          <Sparkles size={18} />
        </div>
        <p className="mt-1 text-xs">{reason}</p>
        <div className="mt-3 space-y-2">
          {rows.map(([l, v]) => (
            <div key={l}>
              <div className="flex justify-between text-xs font-bold"><span>{l}</span><span>{v}</span></div>
              <div className="h-2.5 overflow-hidden rounded-full border-2 border-ink bg-paper"><div className="h-full bg-tomato transition-all duration-700" style={{ width: `${v}%` }} /></div>
            </div>
          ))}
        </div>
      </div>
      <Section title="Title ideas (click to apply)">
        <div className="flex flex-col gap-1.5">
          {(copy?.titles ?? []).map((t) => <button key={t} onClick={() => { onTitle(t); toast("Title updated"); }} className="rounded-xl border-2 border-ink/25 px-3 py-2 text-left text-sm font-semibold transition-all hover:border-ink hover:bg-butter">{t}</button>)}
          {!copy && <div className="h-24 animate-pulse rounded-xl bg-ink/10" />}
        </div>
      </Section>
      <Section title="Hook banner ideas">
        <div className="flex flex-col gap-1.5">
          {(copy?.hooks ?? []).map((t) => <button key={t} onClick={() => { onHook(t); toast("Hook banner updated"); }} className="rounded-xl border-2 border-ink/25 px-3 py-2 text-left text-sm font-semibold transition-all hover:border-ink hover:bg-pink">{t}</button>)}
        </div>
      </Section>
      <Section title="Hashtags">
        <div className="flex flex-wrap gap-1.5">
          {hashtags.map((h) => (
            <button key={h} className="chip hover:bg-pink" onClick={() => onTags(hashtags.filter((x) => x !== h))} title="Remove">{h} ×</button>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          <input className="input" value={tag} onChange={(e) => setTag(e.target.value)} placeholder="Add hashtag"
            onKeyDown={(e) => { if (e.key === "Enter" && tag.trim()) { onTags([...hashtags, "#" + tag.trim().replace(/^#/, "").replace(/\s+/g, "")]); setTag(""); } }} />
          <button className="btn btn-sm" onClick={() => { if (tag.trim()) { onTags([...hashtags, "#" + tag.trim().replace(/^#/, "").replace(/\s+/g, "")]); setTag(""); } }}>Add</button>
        </div>
      </Section>
    </div>
  );
}

type Account = { id: string; platform: string; handle: string; status: string };

function nextSlot(p: PlatformKey) {
  const now = new Date();
  let best: Date | null = null;
  for (const s of PLATFORMS[p].slots) {
    const d = new Date(now);
    d.setHours(s.h, s.m ?? 0, 0, 0);
    d.setDate(d.getDate() + ((s.dow - d.getDay() + 7) % 7));
    if (d <= now) d.setDate(d.getDate() + 7);
    if (!best || d < best) best = d;
  }
  return best!;
}
export const toLocalInput = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

export function PublishPanel({ clipId, hashtags }: { clipId: string; hashtags: string[] }) {
  const { data: accounts } = useApi<Account[]>("/api/accounts");
  const [copy, setCopy] = useState<Copy | null>(null);
  const [sel, setSel] = useState<string[]>([]);
  const [caps, setCaps] = useState<Record<string, string>>({});
  const [when, setWhen] = useState(() => toLocalInput(new Date(Date.now() + 3600_000)));
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  useEffect(() => {
    fetch(`/api/clips/${clipId}/copy`).then((r) => r.json()).then(setCopy).catch(() => {});
  }, [clipId]);
  const connected = (accounts ?? []).filter((a) => a.status === "connected");
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const capFor = (a: Account) => caps[a.id] ?? copy?.captions[a.platform] ?? "";

  async function go(now: boolean) {
    setBusy(true);
    try {
      const captions: Record<string, string> = {};
      for (const a of connected) if (sel.includes(a.id)) captions[a.id] = capFor(a);
      const r = await api<{ count: number }>("/api/posts", "POST", {
        clipId, accountIds: sel, captions, hashtags, scheduledAt: now ? new Date().toISOString() : new Date(when).toISOString(),
      });
      setDone(r.count);
      toast(now ? `Published to ${r.count} account${r.count > 1 ? "s" : ""}` : `Scheduled on ${r.count} account${r.count > 1 ? "s" : ""}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Failed", "err");
    } finally {
      setBusy(false);
    }
  }

  if (accounts && !connected.length)
    return (
      <div className="card-flat bg-lilac p-6 text-center">
        <div className="display text-xl font-extrabold">Connect an account first</div>
        <p className="mt-1 text-sm">Link YouTube, Instagram, X, Facebook, TikTok or LinkedIn to auto-post.</p>
        <Link href="/app/accounts" className="btn btn-ink mt-4">Connect accounts</Link>
      </div>
    );

  return (
    <div>
      <Section title="Post to">
        <div className="grid gap-2">
          {connected.map((a) => (
            <button key={a.id} onClick={() => toggle(a.id)} className={`flex items-center gap-3 rounded-2xl border-2 border-ink p-2.5 text-left transition-all hover:-translate-y-0.5 ${sel.includes(a.id) ? "bg-mint shadow-[3px_3px_0_#17130f]" : "bg-paper"}`}>
              <PlatformBadge p={a.platform} size={34} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold">{a.handle}</div>
                <div className="text-[11px] opacity-60">{PLATFORMS[a.platform as PlatformKey]?.label}</div>
              </div>
              <span className={`grid h-6 w-6 place-items-center rounded-full border-2 border-ink ${sel.includes(a.id) ? "bg-ink text-cream" : ""}`}>{sel.includes(a.id) && <Check size={13} />}</span>
            </button>
          ))}
        </div>
      </Section>
      <Section title="When">
        <input type="datetime-local" className="input" value={when} onChange={(e) => setWhen(e.target.value)} />
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button className="chip hover:bg-butter" onClick={() => setWhen(toLocalInput(new Date(Date.now() + 3600_000)))}>In 1 hour</button>
          <button className="chip hover:bg-butter" onClick={() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); setWhen(toLocalInput(d)); }}>Tomorrow 9am</button>
          {connected.filter((a) => sel.includes(a.id)).slice(0, 3).map((a) => (
            <button key={a.id} title={PLATFORMS[a.platform as PlatformKey]?.tip} className="chip bg-butter hover:bg-tomato hover:text-white" onClick={() => setWhen(toLocalInput(nextSlot(a.platform as PlatformKey)))}>
              <Sparkles size={11} /> Best for {PLATFORMS[a.platform as PlatformKey]?.label.split(" ")[0]}
            </button>
          ))}
        </div>
      </Section>
      <Section title="Captions">
        {!sel.length && <p className="text-sm opacity-60">Select an account to write its caption.</p>}
        {connected.filter((a) => sel.includes(a.id)).map((a) => {
          const v = capFor(a);
          const lim = PLATFORMS[a.platform as PlatformKey]?.limit ?? 2200;
          return (
            <div key={a.id} className="mb-3">
              <div className="mb-1 flex items-center justify-between text-xs font-bold">
                <span className="flex items-center gap-1.5"><PlatformBadge p={a.platform} size={18} /> {a.handle}</span>
                <span className={v.length > lim ? "text-tomato" : "opacity-60"}>{v.length}/{lim}</span>
              </div>
              <textarea className="input min-h-24 text-sm" value={v} onChange={(e) => setCaps((c) => ({ ...c, [a.id]: e.target.value }))} />
            </div>
          );
        })}
      </Section>
      <div className="flex gap-2">
        <button className="btn btn-tomato flex-1" disabled={busy || !sel.length} onClick={() => go(false)}>
          {busy ? <Loader2 className="animate-spin" size={15} /> : <Send size={15} />} Schedule
        </button>
        <button className="btn flex-1" disabled={busy || !sel.length} onClick={() => go(true)}>Post now</button>
      </div>
      {done > 0 && (
        <Link href="/app/scheduler" className="mt-3 block rounded-2xl border-2 border-ink bg-mint p-3 text-center text-sm font-bold">
          ✓ {done} post{done > 1 ? "s" : ""} queued — view in Scheduler →
        </Link>
      )}
    </div>
  );
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button className="btn btn-sm btn-ghost" onClick={() => { navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500); }}>
      {ok ? <Check size={13} /> : <Copy size={13} />} {ok ? "Copied" : label}
    </button>
  );
}
