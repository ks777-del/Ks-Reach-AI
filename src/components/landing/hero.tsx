"use client";

import { AnimatePresence, motion, useMotionTemplate, useMotionValue, useScroll, useSpring, useTransform } from "motion/react";
import { ArrowRight, CalendarCheck, Check, Scissors, Sparkles, Wand2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PLATFORM_KEYS, PlatformBadge } from "@/components/platforms";
import { CaptionOverlay } from "@/components/stage";
import { Logo, ScoreRing } from "@/components/ui";
import { PRESETS, type ClipWord } from "@/lib/captions";
import { Burst, Magnetic, Squiggle } from "./fx";

export function Nav() {
  const { scrollY } = useScroll();
  const bg = useTransform(scrollY, [0, 80], ["rgba(251,247,240,0)", "rgba(251,247,240,0.92)"]);
  const bd = useTransform(scrollY, [0, 80], ["rgba(23,19,15,0)", "rgba(23,19,15,1)"]);
  return (
    <motion.header
      initial={{ y: -80, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.7, ease: [0.2, 0.8, 0.2, 1] }}
      className="fixed inset-x-0 top-4 z-[70] mx-auto flex w-[min(1180px,calc(100%-24px))] items-center justify-between rounded-full border-2 px-4 py-2.5 backdrop-blur-md"
      style={{ backgroundColor: bg, borderColor: bd }}
    >
      <Link href="/"><Logo /></Link>
      <nav className="hidden items-center gap-1 md:flex">
        {[["Features", "#features"], ["How it works", "#how"], ["Caption styles", "#styles"], ["Scheduler", "#scheduler"], ["FAQ", "#faq"]].map(([l, h]) => (
          <a key={h} href={h} className="rounded-full px-3.5 py-1.5 font-display text-sm font-bold transition-colors hover:bg-butter">{l}</a>
        ))}
      </nav>
      <Link href="/app" className="btn btn-sm btn-ink">Open Studio <ArrowRight size={14} /></Link>
    </motion.header>
  );
}

const DEMO = "This one trick doubled my reach in seven days".split(" ");
const DEMO_WORDS: ClipWord[] = DEMO.map((t, i) => ({ t, s: i * 0.5, e: i * 0.5 + 0.45 }));
const DEMO_PRESETS = [0, 2, 1, 4, 3, 9].map((i) => PRESETS[i]);

function PhoneScreen() {
  const [t, setT] = useState(0);
  const [pi, setPi] = useState(0);
  useEffect(() => {
    let cur = 0;
    const id = setInterval(() => {
      cur += 0.05;
      if (cur > DEMO.length * 0.5 + 0.8) {
        cur = 0;
        setPi((p) => (p + 1) % DEMO_PRESETS.length);
      }
      setT(cur);
    }, 50);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-ink" style={{ containerType: "inline-size" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/img/p6954178.jpg" alt="Creator recording a podcast" className="absolute inset-0 h-full w-full scale-110 object-cover" style={{ animation: "float 9s ease-in-out infinite" }} />
      <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/30" />
      <div className="absolute inset-x-0 top-[9%] z-10 flex justify-center px-[6%]">
        <div className="rotate-[-2deg] rounded-[2.4cqw] border-[0.5cqw] border-ink bg-paper px-[3cqw] py-[1.4cqw] font-display text-[5cqw] font-extrabold leading-tight shadow-[0.9cqw_0.9cqw_0_#17130f]">
          Nobody tells you this 👀
        </div>
      </div>
      <CaptionOverlay words={DEMO_WORDS} t={t} style={DEMO_PRESETS[pi].style} preview />
      <div className="absolute inset-x-0 bottom-0 h-[1.4cqw] bg-black/40"><div className="h-full bg-tomato" style={{ width: `${(t / (DEMO.length * 0.5)) * 100}%` }} /></div>
      <div className="absolute right-[4%] top-[34%] z-10 flex flex-col items-center gap-[3cqw] text-white">
        {["♥", "💬", "↗"].map((x) => <span key={x} className="grid h-[9cqw] w-[9cqw] place-items-center rounded-full bg-black/30 text-[4cqw] backdrop-blur">{x}</span>)}
      </div>
      <div className="absolute bottom-[3cqw] left-[4cqw] z-10 rounded-full bg-black/55 px-[2.5cqw] py-[0.8cqw] font-mono text-[2.6cqw] uppercase text-white backdrop-blur">
        Style · {DEMO_PRESETS[pi].name}
      </div>
    </div>
  );
}

function Float({ children, z, className = "", delay = 0, r = 0 }: { children: React.ReactNode; z: number; className?: string; delay?: number; r?: number }) {
  return (
    <div className={`absolute ${className}`} style={{ transform: `translateZ(${z}px)`, transformStyle: "preserve-3d" }}>
      <motion.div
        initial={{ opacity: 0, scale: 0.4, rotate: r - 20 }}
        animate={{ opacity: 1, scale: 1, rotate: r }}
        transition={{ delay: 0.9 + delay, type: "spring", stiffness: 160, damping: 12 }}
      >
        <div style={{ animation: `float ${5 + delay * 3}s ease-in-out ${delay}s infinite`, ["--r" as string]: `${r}deg` }}>{children}</div>
      </motion.div>
    </div>
  );
}

function Scene() {
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const ry = useSpring(useTransform(mx, [-0.5, 0.5], [-26, 26]), { stiffness: 80, damping: 16 });
  const rx = useSpring(useTransform(my, [-0.5, 0.5], [18, -18]), { stiffness: 80, damping: 16 });
  useEffect(() => {
    const m = (e: PointerEvent) => {
      mx.set(e.clientX / window.innerWidth - 0.5);
      my.set(e.clientY / window.innerHeight - 0.5);
    };
    window.addEventListener("pointermove", m);
    return () => window.removeEventListener("pointermove", m);
  }, [mx, my]);
  const orbit = PLATFORM_KEYS;
  return (
    <div className="persp relative ml-[calc(50%-260px)] h-[640px] w-[520px] origin-top scale-[0.62] sm:scale-[0.8] lg:scale-100" style={{ perspective: 1600 }}>
      <motion.div className="preserve3d absolute inset-0" style={{ rotateX: rx, rotateY: ry }}>
        {/* ground shadow */}
        <div className="absolute bottom-6 left-1/2 h-8 w-[300px] -translate-x-1/2 rounded-[50%] bg-ink/25 blur-xl" style={{ transform: "translateX(-50%) translateZ(-120px)" }} />
        {/* big blob behind */}
        <div className="absolute left-1/2 top-1/2 h-[430px] w-[430px] -translate-x-1/2 -translate-y-1/2 animate-[blob_9s_ease-in-out_infinite] border-2 border-ink bg-tomato" style={{ transform: "translate(-50%,-50%) translateZ(-160px)" }} />
        <div className="absolute left-[-30px] top-[60px] h-[170px] w-[170px] animate-[blob_7s_ease-in-out_infinite] border-2 border-ink bg-lilac" style={{ transform: "translateZ(-90px)" }} />

        {/* orbit ring */}
        <div className="preserve3d absolute left-1/2 top-1/2 h-0 w-0" style={{ animation: "spin3d 22s linear infinite" }}>
          {orbit.map((p, i) => (
            <div key={p} className="absolute -left-7 -top-7" style={{ transform: `rotateY(${(360 / orbit.length) * i}deg) translateZ(330px)`, backfaceVisibility: "hidden" }}>
              <div className="rounded-2xl shadow-[4px_4px_0_#17130f]"><PlatformBadge p={p} size={56} /></div>
            </div>
          ))}
        </div>

        {/* phone */}
        <div className="preserve3d absolute left-1/2 top-1/2 h-[580px] w-[286px] -translate-x-1/2 -translate-y-1/2" style={{ transform: "translate(-50%,-50%) translateZ(20px)" }}>
          <div className="absolute inset-0 rounded-[46px] border-[3px] border-ink bg-ink shadow-[14px_14px_0_#17130f]" style={{ transform: "translateZ(-14px)" }} />
          <div className="absolute inset-0 overflow-hidden rounded-[46px] border-[10px] border-ink bg-ink">
            <div className="h-full w-full overflow-hidden rounded-[34px]"><PhoneScreen /></div>
            <div className="absolute left-1/2 top-2 h-5 w-20 -translate-x-1/2 rounded-full bg-ink" />
          </div>
        </div>

        <Float z={150} className="-left-14 top-[84px]" delay={0.1} r={-6}>
          <div className="card flex items-center gap-3 p-3 pr-5">
            <ScoreRing score={98} size={58} />
            <div><div className="label !opacity-100">Viral score</div><div className="display text-lg font-extrabold leading-tight">Hook 96 · Pace 91</div></div>
          </div>
        </Float>
        <Float z={190} className="-right-10 top-[190px]" delay={0.3} r={5}>
          <div className="card w-[210px] p-3">
            <div className="mb-2 flex items-center gap-2 font-display text-sm font-extrabold"><Scissors size={14} /> Trim &amp; cut</div>
            <div className="relative h-9 overflow-hidden rounded-lg border-2 border-ink bg-ink">
              {Array.from({ length: 28 }, (_, i) => <span key={i} className="absolute bottom-1 w-[2px] rounded bg-cream" style={{ left: 6 + i * 6.8, height: 8 + ((i * 37) % 17), animation: `bar ${0.9 + (i % 5) * 0.2}s ease-in-out ${i * 0.04}s infinite`, transformOrigin: "bottom" }} />)}
              <div className="absolute inset-y-0 left-6 right-8 border-x-4 border-butter bg-butter/20" />
              <div className="absolute inset-y-0 left-[88px] w-8 bg-tomato/70" />
            </div>
            <div className="mt-1.5 flex justify-between font-mono text-[10px]"><span>0:12.4</span><span className="text-tomato">✂ 3 fillers cut</span></div>
          </div>
        </Float>
        <Float z={230} className="-bottom-2 -left-6" delay={0.5} r={4}>
          <div className="card flex items-center gap-3 bg-mint p-3 pr-5">
            <span className="grid h-10 w-10 place-items-center rounded-xl border-2 border-ink bg-paper"><CalendarCheck size={20} /></span>
            <div><div className="font-display text-sm font-extrabold">Posting to 4 accounts</div><div className="flex items-center gap-1 font-mono text-[11px]"><Check size={11} /> Thu · 7:00 PM</div></div>
          </div>
        </Float>
        <Float z={110} className="-right-6 top-[28px]" delay={0.2} r={12}><Burst size={92} fill="#FFD23F" /></Float>
        <Float z={260} className="left-[10px] bottom-[170px]" delay={0.6} r={-10}>
          <div className="rotate-[-6deg] rounded-xl border-2 border-ink bg-pink px-3 py-1.5 font-display text-lg font-extrabold shadow-[3px_3px_0_#17130f]">16 fonts ✦</div>
        </Float>
        <Float z={90} className="right-[10px] bottom-[60px]" delay={0.4} r={8}>
          <div className="grid h-16 w-16 place-items-center rounded-full border-2 border-ink bg-cobalt text-white shadow-[3px_3px_0_#17130f]"><Wand2 size={26} /></div>
        </Float>
      </motion.div>
    </div>
  );
}

const WORDS = ["viral shorts.", "scroll-stoppers.", "binge-able reels."];

export function Hero() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [wi, setWi] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setWi((w) => (w + 1) % WORDS.length), 2800);
    return () => clearInterval(id);
  }, []);
  const sx = useMotionValue(50);
  const sy = useMotionValue(30);
  const spot = useMotionTemplate`radial-gradient(600px circle at ${sx}% ${sy}%, rgba(255,210,63,0.55), transparent 60%)`;
  const go = (e?: React.FormEvent) => {
    e?.preventDefault();
    router.push(url.trim() ? `/app?url=${encodeURIComponent(url.trim())}` : "/app");
  };
  return (
    <section
      className="noscroll-x relative min-h-screen pt-28"
      onPointerMove={(e) => {
        sx.set((e.clientX / window.innerWidth) * 100);
        sy.set((e.clientY / window.innerHeight) * 100);
      }}
    >
      <motion.div className="pointer-events-none absolute inset-0" style={{ background: spot }} />
      <div className="pointer-events-none absolute inset-0 opacity-[0.35]" style={{ backgroundImage: "radial-gradient(#17130f33 1.2px, transparent 1.2px)", backgroundSize: "26px 26px" }} />

      <div className="relative mx-auto grid max-w-[1280px] items-center gap-4 px-5 lg:grid-cols-[1.05fr_0.95fr] lg:px-8">
        <div className="relative z-10 pb-10 lg:pb-24">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="chip bg-paper !px-3 !py-1.5 text-sm shadow-[3px_3px_0_#17130f]">
            <span className="grid h-5 w-5 place-items-center rounded-full bg-tomato text-white"><Sparkles size={11} /></span>
            New — AI Clip Editor + auto-posting scheduler
          </motion.div>

          <h1 className="display mt-6 text-[clamp(3.2rem,8.4vw,7.4rem)] font-extrabold leading-[0.88]">
            {["One video.", "A week of"].map((line, li) => (
              <span key={line} className="block overflow-hidden pb-[0.06em]">
                <motion.span className="inline-block" initial={{ y: "110%", rotate: 5 }} animate={{ y: 0, rotate: 0 }} transition={{ delay: 0.2 + li * 0.14, duration: 0.9, ease: [0.2, 0.8, 0.2, 1] }}>
                  {line}
                </motion.span>
              </span>
            ))}
            <span className="relative block h-[1.02em] [perspective:800px]">
              <AnimatePresence mode="wait">
                <motion.span
                  key={WORDS[wi]}
                  className="serif-i absolute left-0 top-0 inline-block origin-bottom whitespace-nowrap text-[1.08em] text-tomato"
                  initial={{ rotateX: -90, opacity: 0, y: 30 }}
                  animate={{ rotateX: 0, opacity: 1, y: 0 }}
                  exit={{ rotateX: 90, opacity: 0, y: -30 }}
                  transition={{ duration: 0.55, ease: [0.2, 0.8, 0.2, 1] }}
                >
                  {WORDS[wi]}
                </motion.span>
              </AnimatePresence>
            </span>
            <Squiggle className="mt-1 h-4 w-[min(420px,70%)]" color="#3446FF" />
          </h1>

          <motion.p initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.7 }} className="mt-6 max-w-xl text-lg leading-relaxed text-ink/80">
            Paste a YouTube, Instagram, X or Facebook link. KS REACH AI finds the moments worth posting, burns in animated subtitles, lets you cut every word, then <b>posts it for you</b> on every channel.
          </motion.p>

          <motion.form onSubmit={go} initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.85 }} className="mt-8 flex max-w-xl flex-col gap-2 rounded-[28px] border-2 border-ink bg-paper p-2 shadow-[6px_6px_0_#17130f] sm:flex-row sm:items-center sm:rounded-full">
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Paste a video link…" aria-label="Video link" className="min-w-0 flex-1 bg-transparent px-5 py-3 text-base outline-none placeholder:text-ink/45" />
            <Magnetic><button type="submit" className="btn btn-tomato !px-6 !py-3.5 text-base">Clip it <ArrowRight size={17} /></button></Magnetic>
          </motion.form>

          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.1 }} className="mt-7 flex flex-wrap items-center gap-3">
            <span className="label !opacity-80">Works with</span>
            {PLATFORM_KEYS.map((p, i) => (
              <motion.span key={p} whileHover={{ y: -8, rotate: i % 2 ? 8 : -8, scale: 1.15 }} className="cursor-pointer"><PlatformBadge p={p} size={36} /></motion.span>
            ))}
          </motion.div>
        </div>

        <div className="relative -mt-16 h-[420px] sm:h-[520px] lg:mt-0 lg:h-[700px]"><Scene /></div>
      </div>
    </section>
  );
}
