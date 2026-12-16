"use client";

import { Flame, Film, Send, Timer } from "lucide-react";
import Link from "next/link";
import { PLATFORMS, PLATFORM_KEYS, PlatformBadge, type PlatformKey } from "@/components/platforms";
import { ScoreRing, useApi } from "@/components/ui";

type Ins = {
  totals: { projects: number; clips: number; avg: number; minutes: number; top: number };
  posts: { scheduled: number; published: number; failed: number; accounts: number };
  byPlatform: { platform: string; n: number }[];
  scoreBuckets: { bucket: number; n: number }[];
  topClips: { id: string; title: string; score: number }[];
};
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function Insights() {
  const { data } = useApi<Ins>("/api/insights", { interval: 10000 });
  if (!data) return <div className="card-flat h-96 animate-pulse" />;
  const t = data.totals;
  const max = Math.max(1, ...data.scoreBuckets.map((b) => b.n));
  const cards = [
    { l: "Videos processed", v: t.projects, i: Film, bg: "bg-butter" },
    { l: "Clips generated", v: t.clips, i: Flame, bg: "bg-tomato text-white" },
    { l: "Source minutes", v: t.minutes, i: Timer, bg: "bg-sky" },
    { l: "Posts published", v: data.posts.published, i: Send, bg: "bg-mint" },
  ];
  return (
    <div>
      <h1 className="display text-4xl font-extrabold sm:text-5xl">Creator <span className="serif-i">insights</span></h1>
      <p className="mt-1 text-sm opacity-70">Live numbers from your workspace, plus when each platform tends to reward posting.</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((c) => (
          <div key={c.l} className={`card lift p-5 ${c.bg}`}>
            <c.i size={26} />
            <div className="display mt-4 text-5xl font-extrabold leading-none">{c.v}</div>
            <div className="label mt-2 !opacity-80">{c.l}</div>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="display text-2xl font-extrabold">Viral score distribution</h2>
          <p className="text-xs opacity-60">Average {t.avg} · best {t.top}</p>
          <div className="mt-6 flex h-44 items-end gap-2">
            {Array.from({ length: 10 }, (_, i) => i * 10).map((b) => {
              const n = data.scoreBuckets.find((x) => x.bucket === b)?.n ?? 0;
              return (
                <div key={b} className="flex flex-1 flex-col items-center gap-1">
                  <span className="font-mono text-[10px]">{n || ""}</span>
                  <div className="w-full rounded-t-lg border-2 border-ink bg-tomato transition-all duration-700" style={{ height: `${(n / max) * 100}%`, minHeight: n ? 6 : 2, opacity: n ? 1 : 0.2 }} />
                  <span className="font-mono text-[10px] opacity-60">{b}</span>
                </div>
              );
            })}
          </div>
        </div>
        <div className="card p-5">
          <h2 className="display text-2xl font-extrabold">Top clips</h2>
          <div className="mt-4 space-y-2.5">
            {!data.topClips.length && <p className="text-sm opacity-60">Generate clips to see your best performers.</p>}
            {data.topClips.map((c, i) => (
              <Link key={c.id} href={`/app/clips/${c.id}`} className="flex items-center gap-3 rounded-2xl border-2 border-ink bg-cream p-2.5 transition-all hover:-translate-y-0.5 hover:bg-butter">
                <span className="display w-6 text-center text-xl font-extrabold">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate font-display font-bold">{c.title}</span>
                <ScoreRing score={c.score} size={42} />
              </Link>
            ))}
          </div>
        </div>
      </div>

      <div className="card mt-6 p-5">
        <h2 className="display text-2xl font-extrabold">Best times to post</h2>
        <p className="mb-4 text-xs opacity-60">General platform guidance — the scheduler&apos;s “Best for…” button jumps to the next of these slots.</p>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {PLATFORM_KEYS.map((p) => (
            <div key={p} className="rounded-2xl border-2 border-ink bg-cream p-3">
              <div className="flex items-center gap-2"><PlatformBadge p={p} size={28} /><b className="font-display">{PLATFORMS[p as PlatformKey].label}</b>
                <span className="chip ml-auto">{data.byPlatform.find((x) => x.platform === p)?.n ?? 0} posts</span></div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {PLATFORMS[p].slots.map((s, i) => <span key={i} className="chip bg-butter">{DOW[s.dow]} {s.h > 12 ? s.h - 12 : s.h}{s.h >= 12 ? "pm" : "am"}</span>)}
              </div>
              <p className="mt-2 text-xs opacity-70">{PLATFORMS[p].tip}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
