"use client";

import { Ban, CalendarClock, CheckCircle2, ChevronLeft, ChevronRight, ExternalLink, Plus, RotateCw, Trash2, XCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { PublishPanel, toLocalInput } from "@/components/editor-panels";
import { PLATFORMS, PlatformBadge, type PlatformKey } from "@/components/platforms";
import { ClipThumb } from "@/components/stage";
import { Empty, Modal, api, toast, useApi } from "@/components/ui";
import type { CaptionStyle, ClipEdit, ClipWord } from "@/lib/captions";

type Post = {
  id: string; caption: string; scheduledAt: string; status: string; publishedAt: string | null; externalUrl: string; error: string;
  account: { id: string; platform: string; handle: string };
  clip: { id: string; title: string; score: number };
  project: { thumbnail: string };
};
type ClipRow = { id: string; title: string; score: number; hashtags: string[]; words: ClipWord[]; style: CaptionStyle; edit: ClipEdit; start: number; end: number; project: { thumbnail: string } };

const STATUS: Record<string, { bg: string; label: string }> = {
  scheduled: { bg: "bg-butter", label: "Scheduled" },
  publishing: { bg: "bg-sky", label: "Publishing…" },
  published: { bg: "bg-mint", label: "Published" },
  failed: { bg: "bg-pink", label: "Failed" },
  cancelled: { bg: "bg-cream", label: "Cancelled" },
};

export default function Scheduler() {
  const { data, reload } = useApi<Post[]>("/api/posts", { interval: 8000 });
  const clips = useApi<ClipRow[]>("/api/clips");
  const [month, setMonth] = useState(() => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); return d; });
  const [day, setDay] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>("all");
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<ClipRow | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editWhen, setEditWhen] = useState("");

  const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const byDay = useMemo(() => {
    const m = new Map<string, Post[]>();
    for (const p of data ?? []) {
      const k = key(new Date(p.scheduledAt));
      m.set(k, [...(m.get(k) ?? []), p]);
    }
    return m;
  }, [data]);

  const cells = useMemo(() => {
    const first = new Date(month);
    const start = new Date(first);
    start.setDate(1 - first.getDay());
    return Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  }, [month]);

  const list = (data ?? []).filter((p) => (filter === "all" || p.status === filter) && (!day || key(new Date(p.scheduledAt)) === day));
  const stats = {
    scheduled: (data ?? []).filter((p) => p.status === "scheduled").length,
    published: (data ?? []).filter((p) => p.status === "published").length,
    failed: (data ?? []).filter((p) => p.status === "failed").length,
  };
  const today = key(new Date());

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-4xl font-extrabold sm:text-5xl">Social <span className="serif-i">scheduler</span></h1>
          <p className="mt-1 text-sm opacity-70">Your content calendar. Posts go out automatically at the scheduled time.</p>
        </div>
        <button className="btn btn-tomato" onClick={() => { setOpen(true); setPick(null); }}><Plus size={16} /> New post</button>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        {[["Scheduled", stats.scheduled, "bg-butter", CalendarClock], ["Published", stats.published, "bg-mint", CheckCircle2], ["Failed", stats.failed, "bg-pink", XCircle]].map(([l, n, bg, Icon]) => {
          const I = Icon as typeof CalendarClock;
          return (
            <div key={l as string} className={`card flex items-center gap-4 p-4 ${bg}`}>
              <I size={28} />
              <div><div className="display text-4xl font-extrabold leading-none">{n as number}</div><div className="label mt-1">{l as string}</div></div>
            </div>
          );
        })}
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="card p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="display text-2xl font-extrabold">{month.toLocaleString("default", { month: "long", year: "numeric" })}</h2>
            <div className="flex gap-2">
              <button aria-label="Previous month" className="grid h-9 w-9 place-items-center rounded-full border-2 border-ink hover:bg-butter" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft size={16} /></button>
              <button className="chip hover:bg-butter" onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); setDay(null); }}>Today</button>
              <button aria-label="Next month" className="grid h-9 w-9 place-items-center rounded-full border-2 border-ink hover:bg-butter" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight size={16} /></button>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1.5 text-center font-mono text-[10px] uppercase opacity-60">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <div key={d}>{d}</div>)}
          </div>
          <div className="mt-1.5 grid grid-cols-7 gap-1.5">
            {cells.map((d) => {
              const k = key(d);
              const ps = byDay.get(k) ?? [];
              const inMonth = d.getMonth() === month.getMonth();
              return (
                <button key={k} onClick={() => setDay(day === k ? null : k)}
                  className={`flex aspect-square flex-col items-center justify-between rounded-xl border-2 p-1 text-xs font-bold transition-all hover:-translate-y-0.5 sm:p-1.5 ${day === k ? "border-ink bg-ink text-cream" : k === today ? "border-ink bg-butter" : inMonth ? "border-ink/30 bg-paper hover:border-ink" : "border-transparent opacity-35"}`}>
                  <span>{d.getDate()}</span>
                  <div className="flex flex-wrap justify-center gap-0.5">
                    {ps.slice(0, 3).map((p) => <span key={p.id} className="h-2 w-2 rounded-full border border-ink sm:h-2.5 sm:w-2.5" style={{ background: PLATFORMS[p.account.platform as PlatformKey]?.color }} />)}
                    {ps.length > 3 && <span className="text-[8px]">+{ps.length - 3}</span>}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {["all", "scheduled", "published", "failed", "cancelled"].map((f) => (
              <button key={f} onClick={() => setFilter(f)} className={`chip !px-3 !py-1.5 capitalize ${filter === f ? "!bg-ink !text-cream" : "hover:bg-butter"}`}>{f}</button>
            ))}
            {day && <button className="chip bg-lilac" onClick={() => setDay(null)}>Day filter ×</button>}
          </div>
          {!list.length ? (
            <Empty title="No posts here" sub="Create a post to fill your calendar." action={<button className="btn btn-ink" onClick={() => setOpen(true)}>Schedule a clip</button>} />
          ) : (
            <div className="space-y-3">
              {list.map((p) => (
                <div key={p.id} className="card-flat flex gap-3 bg-paper p-3">
                  <div className="w-14 shrink-0 overflow-hidden rounded-lg border-2 border-ink">
                    {p.project.thumbnail ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.project.thumbnail} alt="" className="aspect-[9/16] h-full w-full object-cover" />
                    ) : <div className="aspect-[9/16] bg-gradient-to-br from-lilac to-pink" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <PlatformBadge p={p.account.platform} size={22} />
                      <span className="truncate text-sm font-bold">{p.account.handle}</span>
                      <span className={`chip ml-auto ${STATUS[p.status]?.bg}`}>{STATUS[p.status]?.label}</span>
                    </div>
                    <div className="mt-1 truncate font-display font-bold">{p.clip.title}</div>
                    <div className="line-clamp-2 text-xs opacity-70">{p.caption}</div>
                    {editing === p.id ? (
                      <div className="mt-2 flex gap-2">
                        <input type="datetime-local" className="input !py-1.5 text-sm" value={editWhen} onChange={(e) => setEditWhen(e.target.value)} />
                        <button className="btn btn-sm" onClick={async () => { await api(`/api/posts/${p.id}`, "PATCH", { scheduledAt: new Date(editWhen).toISOString() }); setEditing(null); toast("Rescheduled"); reload(); }}>Save</button>
                      </div>
                    ) : (
                      <div className="mt-1 font-mono text-[11px] opacity-70">{new Date(p.status === "published" && p.publishedAt ? p.publishedAt : p.scheduledAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</div>
                    )}
                    {p.error && <div className="mt-1 text-xs font-semibold text-tomato">{p.error}</div>}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {p.status === "scheduled" && <>
                        <button className="chip hover:bg-butter" onClick={() => { setEditing(p.id); setEditWhen(toLocalInput(new Date(p.scheduledAt))); }}><CalendarClock size={11} /> Reschedule</button>
                        <button className="chip hover:bg-pink" onClick={async () => { await api(`/api/posts/${p.id}`, "PATCH", { action: "cancel" }); reload(); }}><Ban size={11} /> Cancel</button>
                      </>}
                      {(p.status === "failed" || p.status === "cancelled") && <button className="chip hover:bg-butter" onClick={async () => { await api(`/api/posts/${p.id}`, "PATCH", { action: "retry" }); reload(); toast("Retrying…"); }}><RotateCw size={11} /> Post now</button>}
                      {p.status === "published" && p.externalUrl && <a className="chip hover:bg-mint" href={p.externalUrl} target="_blank" rel="noreferrer"><ExternalLink size={11} /> View post</a>}
                      <button className="chip hover:bg-pink" onClick={async () => { await api(`/api/posts/${p.id}`, "DELETE"); reload(); }}><Trash2 size={11} /> Delete</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <Modal open={open} onClose={() => { setOpen(false); reload(); }} title={pick ? "Schedule post" : "Pick a clip"} wide>
        {!pick ? (
          !clips.data?.length ? <Empty title="No clips yet" sub="Generate clips in the Studio first." /> : (
            <div className="grid max-h-[60vh] grid-cols-2 gap-4 overflow-auto p-1 sm:grid-cols-3 md:grid-cols-4">
              {clips.data.map((c) => (
                <button key={c.id} onClick={() => setPick(c)} className="card-flat overflow-hidden text-left transition-transform hover:-translate-y-1 hover:shadow-[4px_4px_0_#17130f]">
                  <ClipThumb thumbnail={c.project.thumbnail} seed={c.id} edit={{ ...c.edit, aspect: "9:16" }} style={c.style} words={c.words} start={c.start} end={c.end} />
                  <div className="line-clamp-2 p-2 text-xs font-bold">{c.title}</div>
                </button>
              ))}
            </div>
          )
        ) : (
          <div>
            <div className="mb-4 flex items-center gap-3 rounded-2xl border-2 border-ink bg-cream p-2">
              <div className="w-12 overflow-hidden rounded-lg border-2 border-ink"><ClipThumb thumbnail={pick.project.thumbnail} seed={pick.id} edit={{ ...pick.edit, aspect: "9:16", hookEnabled: false }} style={pick.style} words={[]} start={pick.start} end={pick.end} /></div>
              <div className="font-display font-bold">{pick.title}</div>
              <button className="chip ml-auto" onClick={() => setPick(null)}>Change</button>
            </div>
            <PublishPanel clipId={pick.id} hashtags={pick.hashtags} />
          </div>
        )}
      </Modal>
    </div>
  );
}
