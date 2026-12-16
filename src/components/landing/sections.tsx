"use client";

import { AnimatePresence, motion, useScroll, useTransform } from "motion/react";
import {
  ArrowRight, BarChart3, CalendarClock, Captions, Check, Clapperboard, Eraser, Heart, Layers, LayoutTemplate, Link2, MessageSquareQuote,
  Palette, Plus, Scissors, Search, Share2, Sparkles, Wand2,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { PLATFORM_KEYS, PlatformBadge, PlatformIcon, PLATFORMS } from "@/components/platforms";
import { CaptionOverlay } from "@/components/stage";
import { Logo, ScoreRing } from "@/components/ui";
import { BACKGROUNDS, CAPTION_FONTS, PRESETS, fontCss, type CaptionStyle, type ClipWord } from "@/lib/captions";
import { Burst, Magnetic, Reveal, Squiggle, TiltCard } from "./fx";

export function Marquee() {
  const items = ["YouTube", "Instagram Reels", "X posts", "Facebook Reels", "TikTok", "LinkedIn", "Viral score", "Word-level cuts", "16 fonts", "Auto-posting", "Brand kit", "Split-screen"];
  return (
    <div className="relative z-10 -rotate-1 overflow-hidden border-y-2 border-ink bg-ink py-4 text-cream">
      <div className="flex w-max animate-marquee gap-10 whitespace-nowrap">
        {[...items, ...items, ...items, ...items].map((x, i) => (
          <span key={i} className="display flex items-center gap-10 text-3xl font-extrabold uppercase">
            {x} <Burst size={34} fill={["#FF5A36", "#FFD23F", "#A8E6C3", "#FFB3D1"][i % 4]} />
          </span>
        ))}
      </div>
    </div>
  );
}

function SectionTitle({ kicker, children, sub, light }: { kicker: string; children: React.ReactNode; sub?: string; light?: boolean }) {
  return (
    <Reveal className="mx-auto mb-14 max-w-3xl text-center">
      <span className={`chip ${light ? "!bg-transparent !text-cream !border-cream/40" : "bg-paper"}`}>{kicker}</span>
      <h2 className="display mt-5 text-[clamp(2.4rem,6vw,5rem)] font-extrabold leading-[0.92]">{children}</h2>
      {sub && <p className={`mx-auto mt-5 max-w-xl text-lg ${light ? "text-cream/70" : "text-ink/70"}`}>{sub}</p>}
    </Reveal>
  );
}

export function HowItWorks() {
  const steps = [
    { n: "01", t: "Paste any link", d: "YouTube, Instagram Reels, X posts, Facebook Reels — or upload a file.", bg: "bg-butter", icon: Link2, rot: "-rotate-2" },
    { n: "02", t: "AI finds the gold", d: "Transcribes, scores every moment on hook, pacing, engagement & emotion, and cuts the best ones.", bg: "bg-pink", icon: Sparkles, rot: "rotate-1" },
    { n: "03", t: "Edit & auto-post", d: "Trim, cut words, restyle subtitles — then schedule to every connected channel.", bg: "bg-mint", icon: CalendarClock, rot: "-rotate-1" },
  ];
  return (
    <section id="how" className="relative mx-auto max-w-[1200px] px-5 py-28">
      <SectionTitle kicker="How it works" sub="From link to scheduled post in about the time it takes to make coffee.">
        Three steps. <span className="serif-i text-tomato">Zero</span> editing software.
      </SectionTitle>
      <div className="grid gap-8 md:grid-cols-3">
        {steps.map((s, i) => (
          <Reveal key={s.n} delay={i * 0.12}>
            <TiltCard className={`card h-full ${s.bg} p-7 ${s.rot}`} max={14}>
              <div style={{ transform: "translateZ(40px)" }}>
                <div className="flex items-start justify-between">
                  <span className="display text-7xl font-extrabold leading-none text-ink/90">{s.n}</span>
                  <span className="grid h-14 w-14 place-items-center rounded-2xl border-2 border-ink bg-paper shadow-[3px_3px_0_#17130f]"><s.icon size={26} /></span>
                </div>
                <h3 className="display mt-8 text-3xl font-extrabold leading-none">{s.t}</h3>
                <p className="mt-3 text-base text-ink/80">{s.d}</p>
              </div>
            </TiltCard>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

function CutDemo() {
  const words = "so basically um this is like the one thing nobody actually tells you".split(" ");
  const [on, setOn] = useState(false);
  useEffect(() => {
    const id = setInterval(() => setOn((o) => !o), 2200);
    return () => clearInterval(id);
  }, []);
  const filler = new Set(["basically", "um", "like", "actually"]);
  return (
    <div className="mt-5 flex flex-wrap gap-1.5">
      {words.map((w, i) => (
        <span key={i} className={`rounded-md border-2 border-ink px-1.5 py-0.5 font-mono text-xs transition-all duration-500 ${on && filler.has(w) ? "bg-tomato/30 text-ink/40 line-through" : "bg-paper"}`}>{w}</span>
      ))}
    </div>
  );
}

function PromptDemo() {
  const prompts = ["funny stories", "career advice", "pricing tips", "hot takes"];
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setI((x) => (x + 1) % prompts.length), 2000);
    return () => clearInterval(id);
  }, [prompts.length]);
  return (
    <div className="mt-5 flex items-center gap-2 rounded-full border-2 border-ink bg-paper px-3 py-2 text-sm">
      <Search size={15} />
      <span className="opacity-60">Find moments about</span>
      <AnimatePresence mode="wait">
        <motion.b key={i} initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -12, opacity: 0 }}>{prompts[i]}</motion.b>
      </AnimatePresence>
    </div>
  );
}

export function Features() {
  const small = [
    { i: Eraser, t: "Filler-word remover", d: "One click cuts every um, uh and like." },
    { i: LayoutTemplate, t: "Reframe & ratios", d: "9:16, 1:1, 16:9 with zoom and pan." },
    { i: Palette, t: "Brand kit", d: "Save your caption style, reuse it everywhere." },
    { i: Share2, t: "Public share pages", d: "A link anyone can open — no login." },
    { i: MessageSquareQuote, t: "Titles, hooks, hashtags", d: "Copy written per platform, one click." },
    { i: Captions, t: "SRT & VTT export", d: "Take the subtitles anywhere." },
    { i: BarChart3, t: "Best-time guidance", d: "Scheduler jumps to proven posting slots." },
    { i: Layers, t: "Split-screen loops", d: "Candy-colored loops under your clip." },
  ];
  return (
    <section id="features" className="relative mx-auto max-w-[1280px] px-5 py-24">
      <SectionTitle kicker="Features" sub="Everything the clipping tools do — plus the stuff they make you pay three subscriptions for.">
        Built for people who <span className="serif-i text-cobalt">post daily</span>.
      </SectionTitle>
      <div className="grid gap-6 md:grid-cols-6">
        <Reveal className="md:col-span-3 md:row-span-2">
          <TiltCard className="card h-full bg-tomato p-8 text-white" max={6}>
            <div style={{ transform: "translateZ(30px)" }}>
              <span className="chip !border-white/60 !bg-transparent !text-white">Viral score</span>
              <h3 className="display mt-4 text-5xl font-extrabold leading-[0.9]">Know what will pop <span className="serif-i">before</span> you post.</h3>
              <p className="mt-4 max-w-md text-white/85">Every clip is scored on hook strength, pacing, engagement and emotion — with the reason spelled out in plain English.</p>
              <div className="mt-8 grid grid-cols-2 gap-4">
                {[["Hook", 96], ["Pacing", 88], ["Engagement", 91], ["Emotion", 72]].map(([l, v]) => (
                  <div key={l as string} className="rounded-2xl border-2 border-ink bg-paper p-3 text-ink">
                    <div className="flex justify-between text-xs font-bold"><span>{l}</span><span>{v}</span></div>
                    <div className="mt-2 h-3 overflow-hidden rounded-full border-2 border-ink bg-cream">
                      <motion.div className="h-full bg-tomato" initial={{ width: 0 }} whileInView={{ width: `${v}%` }} viewport={{ once: true }} transition={{ duration: 1.2, delay: 0.3 }} />
                    </div>
                  </div>
                ))}
              </div>
              <div className="absolute -right-5 -top-6 rotate-12" style={{ transform: "translateZ(80px) rotate(12deg)" }}><ScoreRing score={98} size={84} /></div>
            </div>
          </TiltCard>
        </Reveal>
        <Reveal className="md:col-span-3" delay={0.1}>
          <TiltCard className="card h-full bg-butter p-7" max={8}>
            <Scissors size={26} />
            <h3 className="display mt-3 text-3xl font-extrabold leading-none">Edit video like a doc</h3>
            <p className="mt-2 text-sm text-ink/75">Click a word in the transcript to cut it from the video. Drag handles to trim. Split anywhere.</p>
            <CutDemo />
          </TiltCard>
        </Reveal>
        <Reveal className="md:col-span-3" delay={0.15}>
          <TiltCard className="card h-full bg-lilac p-7" max={8}>
            <Wand2 size={26} />
            <h3 className="display mt-3 text-3xl font-extrabold leading-none">Prompt-based clipping</h3>
            <p className="mt-2 text-sm text-ink/75">Tell the AI what you want and re-clip the same video around a topic in seconds.</p>
            <PromptDemo />
          </TiltCard>
        </Reveal>
      </div>
      <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {small.map((s, i) => (
          <Reveal key={s.t} delay={(i % 4) * 0.07}>
            <div className="card lift h-full p-5">
              <span className="grid h-11 w-11 place-items-center rounded-xl border-2 border-ink" style={{ background: ["#FFD23F", "#A8E6C3", "#FFB3D1", "#A9D6FF", "#C9B8FF", "#FF5A36", "#FFD23F", "#A8E6C3"][i] }}><s.i size={20} /></span>
              <h4 className="display mt-4 text-xl font-extrabold leading-tight">{s.t}</h4>
              <p className="mt-1 text-sm text-ink/70">{s.d}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

function StyleTile({ s, name }: { s: CaptionStyle; name: string }) {
  return (
    <div className="group relative flex h-36 w-64 shrink-0 flex-col items-center justify-center overflow-hidden rounded-3xl border-2 border-cream/30 bg-gradient-to-br from-ink2 to-black transition-all duration-300 hover:-translate-y-2 hover:rotate-2 hover:border-butter">
      <div
        className="px-3 text-center leading-none transition-transform duration-300 group-hover:scale-110"
        style={{
          fontFamily: fontCss(s.fontKey), fontSize: Math.min(34, Math.max(18, s.size * 3)), textTransform: s.uppercase ? "uppercase" : "none", color: s.color,
          WebkitTextStroke: s.strokeWidth ? `${Math.min(3, s.strokeWidth * 0.5)}px ${s.strokeColor}` : undefined, paintOrder: "stroke fill",
          background: s.bgColor || undefined, padding: s.bgColor ? "6px 10px" : undefined, borderRadius: 8,
          textShadow: s.shadow === "hard" ? "3px 3px 0 #000" : s.shadow === "glow" ? `0 0 14px ${s.activeColor}` : s.shadow === "soft" ? "0 3px 8px rgba(0,0,0,.6)" : undefined,
        }}
      >
        Go <span style={{ color: s.activeColor, background: s.activeBg || undefined, borderRadius: 6, padding: s.activeBg ? "0 6px" : undefined }}>viral</span> today
      </div>
      <span className="absolute bottom-2 font-mono text-[10px] uppercase tracking-wider text-cream/60">{name}</span>
    </div>
  );
}

export function Styles() {
  const rowA = PRESETS.slice(0, 8);
  const rowB = PRESETS.slice(8);
  return (
    <section id="styles" className="relative -mt-4 overflow-hidden bg-ink py-28 text-cream">
      <div className="pointer-events-none absolute -left-20 top-10 h-72 w-72 animate-[blob_10s_ease-in-out_infinite] bg-tomato/30 blur-3xl" />
      <div className="pointer-events-none absolute -right-20 bottom-10 h-72 w-72 animate-[blob_12s_ease-in-out_infinite] bg-butter/20 blur-3xl" />
      <SectionTitle light kicker="Subtitle studio" sub="16 fonts, 16 ready-made styles, unlimited colors, 7 animations. Save yours to a brand kit and reuse it on every clip.">
        16 fonts. <span className="serif-i text-butter">Infinite</span> vibes.
      </SectionTitle>
      {[rowA, rowB].map((row, ri) => (
        <div key={ri} className="mb-5 flex w-max gap-5" style={{ animation: `marquee ${55 + ri * 10}s linear infinite ${ri ? "reverse" : "normal"}` }}>
          {[...row, ...row, ...row, ...row].map((p, i) => <StyleTile key={i} s={p.style} name={p.name} />)}
        </div>
      ))}
      <div className="mx-auto mt-14 flex max-w-5xl flex-wrap justify-center gap-x-6 gap-y-2 px-5">
        {CAPTION_FONTS.map((f, i) => (
          <motion.span key={f.key} whileHover={{ scale: 1.25, rotate: i % 2 ? 3 : -3, color: "#FFD23F" }} className="cursor-default text-3xl sm:text-4xl" style={{ fontFamily: f.css }}>{f.label}</motion.span>
        ))}
      </div>
    </section>
  );
}

const SHOW: ClipWord[] = "Stop scrolling this is the part everyone skips".split(" ").map((t, i) => ({ t, s: i * 0.55, e: i * 0.55 + 0.5 }));

export function EditorShowcase() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "center center"] });
  const rotateX = useTransform(scrollYProgress, [0, 1], [38, 0]);
  const scale = useTransform(scrollYProgress, [0, 1], [0.82, 1]);
  const y = useTransform(scrollYProgress, [0, 1], [120, 0]);
  const [t, setT] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setT((x) => (x > 5.4 ? 0 : x + 0.05)), 50);
    return () => clearInterval(id);
  }, []);
  const style = PRESETS[2].style;
  return (
    <section className="relative mx-auto max-w-[1280px] px-5 py-28">
      <SectionTitle kicker="AI Clip Editor" sub="The editor is where KS REACH AI pulls ahead. Real-time preview, word-level cuts, styling, and publishing — in one screen.">
        Your <span className="serif-i text-tomato">pocket</span> post-production team.
      </SectionTitle>
      <div ref={ref} className="persp" style={{ perspective: 1800 }}>
        <motion.div style={{ rotateX, scale, y, transformOrigin: "50% 100%" }} className="card overflow-hidden !rounded-[28px] !shadow-[14px_14px_0_#17130f]">
          <div className="flex items-center gap-2 border-b-2 border-ink bg-cream px-4 py-3">
            {["#FF5A36", "#FFD23F", "#A8E6C3"].map((c) => <span key={c} className="h-3.5 w-3.5 rounded-full border-2 border-ink" style={{ background: c }} />)}
            <span className="mx-auto font-mono text-xs opacity-60">ksreach.ai / editor / “Nobody tells you this”</span>
          </div>
          <div className="grid gap-0 md:grid-cols-[1fr_360px]">
            <div className="panel-dark !rounded-none p-6 sm:p-8" style={{ backgroundImage: "radial-gradient(#ffffff14 1.5px, transparent 1.5px)", backgroundSize: "22px 22px" }}>
              <div className="mx-auto w-[min(100%,250px)] overflow-hidden rounded-3xl shadow-[0_0_0_3px_#F3ECE0,8px_8px_0_3px_#FF5A36]">
                <div className="relative aspect-[9/16] overflow-hidden bg-ink" style={{ containerType: "inline-size" }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/img/p9660718.jpg" alt="" className="absolute inset-0 h-full w-full object-cover" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
                  <CaptionOverlay words={SHOW} t={t} style={style} preview />
                </div>
              </div>
              <div className="mx-auto mt-7 max-w-xl">
                <div className="relative h-16 overflow-hidden rounded-2xl border-2 border-cream/40 bg-black/40">
                  {Array.from({ length: 70 }, (_, i) => <span key={i} className="absolute bottom-2 w-[3px] rounded bg-cream/80" style={{ left: `${3 + i * 1.35}%`, height: `${20 + ((i * 53) % 55)}%` }} />)}
                  <div className="absolute inset-y-0 left-[12%] right-[18%] border-x-[6px] border-y-4 border-butter bg-butter/10" />
                  <div className="absolute inset-y-0 left-[44%] w-[9%] bg-tomato/60" style={{ backgroundImage: "repeating-linear-gradient(45deg,rgba(255,255,255,.3) 0 4px,transparent 4px 8px)" }} />
                  <div className="absolute inset-y-0 w-0.5 bg-tomato" style={{ left: `${12 + (t / 5.5) * 70}%` }} />
                </div>
              </div>
            </div>
            <div className="border-t-2 border-ink bg-paper p-5 md:border-l-2 md:border-t-0">
              <div className="mb-4 flex flex-wrap gap-1.5">
                {["Captions", "Transcript", "Layout", "AI Studio", "Publish"].map((x, i) => <span key={x} className={`chip ${i === 0 ? "!bg-ink !text-cream" : ""}`}>{x}</span>)}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {PRESETS.slice(0, 4).map((p) => <div key={p.id} className="h-16"><StyleTileMini s={p.style} name={p.name} /></div>)}
              </div>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {["#FFFFFF", "#FFD23F", "#FF5A36", "#7CFF6B", "#5BE3FF", "#FFB3D1", "#C9B8FF", "#3446FF"].map((c) => <span key={c} className="h-6 w-6 rounded-full border-2 border-ink" style={{ background: c }} />)}
              </div>
              <div className="mt-4 rounded-2xl border-2 border-ink bg-mint p-3 text-sm"><b>Viral score 94</b><div className="text-xs">Opens with a strong hook · Punchy pacing (2.9 words/sec)</div></div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

function StyleTileMini({ s, name }: { s: CaptionStyle; name: string }) {
  return (
    <div className="relative grid h-full place-items-center overflow-hidden rounded-xl border-2 border-ink bg-gradient-to-br from-ink2 to-ink">
      <span style={{ fontFamily: fontCss(s.fontKey), color: s.color, fontSize: 18, textTransform: s.uppercase ? "uppercase" : "none", WebkitTextStroke: s.strokeWidth ? `1px ${s.strokeColor}` : undefined }}>
        Viral <span style={{ color: s.activeColor }}>now</span>
      </span>
      <span className="absolute bottom-0.5 font-mono text-[8px] uppercase text-cream/60">{name}</span>
    </div>
  );
}

export function SchedulerSection() {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((x) => x + 1), 1600);
    return () => clearInterval(id);
  }, []);
  const posts = [
    { p: "tiktok", t: "7:00 PM", d: "Tonight" },
    { p: "instagram", t: "11:30 AM", d: "Tomorrow" },
    { p: "youtube", t: "3:00 PM", d: "Thursday" },
    { p: "x", t: "9:00 AM", d: "Friday" },
    { p: "linkedin", t: "8:15 AM", d: "Saturday" },
  ];
  return (
    <section id="scheduler" className="relative mx-auto max-w-[1280px] px-5 py-28">
      <div className="grid items-center gap-14 lg:grid-cols-2">
        <Reveal>
          <span className="chip bg-paper">Social scheduler</span>
          <h2 className="display mt-5 text-[clamp(2.4rem,6vw,5rem)] font-extrabold leading-[0.92]">
            Connect once. <span className="serif-i text-cobalt">Auto-post</span> forever.
          </h2>
          <p className="mt-5 max-w-lg text-lg text-ink/75">Link YouTube, Instagram, X, Facebook, TikTok and LinkedIn. Pick a clip, pick channels, pick a time — each platform gets its own caption, hashtags and character-count check.</p>
          <ul className="mt-7 space-y-3">
            {["Multiple accounts per platform", "Calendar view with reschedule & retry", "“Best time” buttons per platform", "Per-platform captions written for you"].map((x) => (
              <li key={x} className="flex items-center gap-3 font-display text-lg font-bold"><span className="grid h-7 w-7 place-items-center rounded-full border-2 border-ink bg-mint"><Check size={15} /></span>{x}</li>
            ))}
          </ul>
          <Magnetic className="mt-9"><Link href="/app/scheduler" className="btn btn-ink !px-6 !py-3.5">Open the scheduler <ArrowRight size={16} /></Link></Magnetic>
        </Reveal>

        <Reveal delay={0.1}>
          <TiltCard className="card bg-sky p-5" max={7}>
            <div style={{ transform: "translateZ(30px)" }}>
              <div className="mb-3 flex items-center justify-between"><span className="display text-2xl font-extrabold">This week</span><span className="chip bg-paper"><CalendarClock size={12} /> {posts.length} queued</span></div>
              <div className="space-y-2.5">
                {posts.map((x, i) => {
                  const done = tick % (posts.length + 2) > i;
                  return (
                    <motion.div key={x.p} layout className="flex items-center gap-3 rounded-2xl border-2 border-ink bg-paper p-2.5" whileHover={{ x: 8 }}>
                      <PlatformBadge p={x.p} size={38} />
                      <div className="flex-1"><div className="font-display font-bold">{PLATFORMS[x.p as keyof typeof PLATFORMS].label}</div><div className="font-mono text-xs opacity-60">{x.d} · {x.t}</div></div>
                      <span className={`chip transition-colors duration-500 ${done ? "bg-mint" : "bg-butter"}`}>{done ? <><Check size={11} /> Posted</> : "Scheduled"}</span>
                    </motion.div>
                  );
                })}
              </div>
              <div className="absolute -right-6 -top-8" style={{ transform: "translateZ(80px)" }}><Burst size={86} fill="#FF5A36" /></div>
            </div>
          </TiltCard>
        </Reveal>
      </div>
    </section>
  );
}

export function Stats() {
  const s = [["6", "platforms to post on"], ["16", "caption fonts"], ["7", "subtitle animations"], ["∞", "brand presets"]];
  return (
    <section className="mx-auto max-w-[1200px] px-5 pb-10">
      <div className="grid grid-cols-2 gap-5 md:grid-cols-4">
        {s.map(([n, l], i) => (
          <Reveal key={l} delay={i * 0.08}>
            <div className="card lift p-6 text-center" style={{ background: ["#FFD23F", "#FFB3D1", "#A8E6C3", "#C9B8FF"][i] }}>
              <div className="display text-7xl font-extrabold leading-none">{n}</div>
              <div className="label mt-2 !opacity-80">{l}</div>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

const FAQ = [
  ["Which links can I paste?", "YouTube (videos and Shorts), Instagram Reels, X posts, Facebook Reels, TikTok links, and direct MP4/MOV/WebM uploads. YouTube videos with captions get word-accurate transcripts; for social posts we time the post text and let you refine it in the editor."],
  ["How does the AI pick clips?", "It scores every candidate window on hook strength, pacing, engagement language and emotional peaks, then keeps the best non-overlapping moments. You can steer it with a prompt like “funny stories” and re-clip instantly."],
  ["Can I edit the clips after they're generated?", "Yes — the AI Clip Editor lets you drag-trim, split at the playhead, cut individual words (or every filler word at once), fix typos, reframe, change aspect ratio, and restyle subtitles with 16 fonts and unlimited colors."],
  ["How does auto-posting work?", "Connect your accounts, choose a clip, platforms and a time. The scheduler publishes at that moment and tracks status — with retry and reschedule if anything fails."],
  ["Is there a brand kit?", "Yes. Save any caption style — font, colors, animation, position — and apply it to future clips in one click."],
];

export function Faq() {
  const [open, setOpen] = useState(0);
  return (
    <section id="faq" className="mx-auto max-w-3xl px-5 py-24">
      <SectionTitle kicker="FAQ">Questions, <span className="serif-i text-tomato">answered</span>.</SectionTitle>
      <div className="space-y-3">
        {FAQ.map(([q, a], i) => (
          <div key={q} className={`card-flat overflow-hidden transition-colors ${open === i ? "bg-butter" : "bg-paper"}`}>
            <button className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left font-display text-xl font-bold" onClick={() => setOpen(open === i ? -1 : i)} aria-expanded={open === i}>
              {q}
              <motion.span animate={{ rotate: open === i ? 135 : 0 }} className="grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-ink bg-paper"><Plus size={16} /></motion.span>
            </button>
            <AnimatePresence initial={false}>
              {open === i && (
                <motion.div initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} className="overflow-hidden">
                  <p className="px-5 pb-5 text-ink/80">{a}</p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ))}
      </div>
    </section>
  );
}

export function FinalCta() {
  return (
    <section className="relative mx-4 mb-4 overflow-hidden rounded-[40px] border-2 border-ink bg-tomato px-6 py-24 text-center text-white sm:mx-8">
      <div className="pointer-events-none absolute -left-10 -top-10 h-60 w-60 animate-[blob_8s_ease-in-out_infinite] border-2 border-ink bg-butter" />
      <div className="pointer-events-none absolute -bottom-16 -right-10 h-72 w-72 animate-[blob_10s_ease-in-out_infinite] border-2 border-ink bg-lilac" />
      <Reveal className="relative">
        <h2 className="display mx-auto max-w-4xl text-[clamp(2.8rem,8vw,7rem)] font-extrabold leading-[0.88]">
          Your next 30 posts are <span className="serif-i text-butter">already</span> in that video.
        </h2>
        <Magnetic className="mt-10"><Link href="/app" className="btn !bg-ink !px-8 !py-4 text-lg !text-cream !shadow-[5px_5px_0_#FFD23F]">Start clipping — free <ArrowRight size={18} /></Link></Magnetic>
        <div className="mt-6 flex justify-center gap-2.5">{PLATFORM_KEYS.map((p) => <span key={p} className="grid h-10 w-10 place-items-center rounded-full border-2 border-ink bg-paper text-ink"><PlatformIcon p={p} size={18} /></span>)}</div>
      </Reveal>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-4 px-8 py-10">
      <Logo />
      <div className="flex items-center gap-6 font-display text-sm font-bold">
        <Link href="/app">Studio</Link><Link href="/app/library">Library</Link><Link href="/app/scheduler">Scheduler</Link><Link href="/app/insights">Insights</Link>
      </div>
      <div className="flex items-center gap-1.5 font-mono text-xs opacity-60">Made with <Heart size={12} fill="currentColor" className="text-tomato" /> by KS REACH AI · <Clapperboard size={12} /> © 2026</div>
    </footer>
  );
}

export { BACKGROUNDS, Squiggle };
