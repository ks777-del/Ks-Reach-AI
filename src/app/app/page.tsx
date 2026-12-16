"use client";

import { ArrowRight, Clock, Loader2, Sparkles, Trash2, UploadCloud, Wand2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PLATFORM_KEYS, PlatformBadge, PlatformIcon } from "@/components/platforms";
import { Empty, api, toast, useApi } from "@/components/ui";
import { fmtDur } from "@/lib/captions";

type ProjectRow = {
  id: string; title: string; platform: string; thumbnail: string; status: string; stage: string; progress: number;
  durationSec: number; clipCount: number; topScore: number; createdAt: string; author: string;
};

const SAMPLES = [
  { label: "Steve Jobs · Stanford", url: "https://www.youtube.com/watch?v=UF8uR6Z6KLc" },
  { label: "Simon Sinek · Start With Why", url: "https://www.youtube.com/watch?v=u4ZoJKF_VuA" },
  { label: "Randy Pausch · Last Lecture", url: "https://www.youtube.com/watch?v=ji5_MqicxSo" },
];

function detect(u: string) {
  const s = u.toLowerCase();
  if (/youtu\.?be/.test(s)) return "youtube";
  if (s.includes("instagram.com")) return "instagram";
  if (/(^|\/\/|\.)(x|twitter)\.com/.test(s)) return "x";
  if (/facebook\.com|fb\.watch/.test(s)) return "facebook";
  if (s.includes("tiktok.com")) return "tiktok";
  return "";
}

export default function Studio() {
  const router = useRouter();
  const { data, reload, loading } = useApi<ProjectRow[]>("/api/projects", { interval: 4000 });
  const [url, setUrl] = useState("");
  const [prompt, setPrompt] = useState("");
  const [len, setLen] = useState("30-60");
  const [count, setCount] = useState(6);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const plat = detect(url);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("url");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (q) setUrl(q);
  }, []);

  async function submit(u = url) {
    if (!u.trim()) return toast("Paste a video link first", "err");
    setBusy(true);
    try {
      const r = await api<{ id: string }>("/api/projects", "POST", { url: u.trim(), prompt, clipLength: len, clipCount: count });
      router.push(`/app/projects/${r.id}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Failed", "err");
      setBusy(false);
    }
  }

  async function upload(f: File) {
    setUploading(true);
    try {
      const r = await fetch(`/api/upload?name=${encodeURIComponent(f.name)}`, { method: "POST", body: f });
      const j = await r.json().catch(() => ({ error: "Upload failed" }));
      if (!r.ok) throw new Error(j.error);
      const abs = `${location.origin}${j.url}`;
      await submit(abs);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Upload failed", "err");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div>
      <section className="relative overflow-hidden rounded-[32px] border-2 border-ink bg-butter p-6 shadow-[8px_8px_0_#17130f] sm:p-10">
        <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 animate-[blob_9s_ease-in-out_infinite] bg-tomato opacity-90" />
        <div className="pointer-events-none absolute -bottom-20 right-40 h-48 w-48 animate-[blob_11s_ease-in-out_infinite] bg-pink" />
        <div className="relative max-w-3xl">
          <span className="chip bg-paper"><Sparkles size={13} /> AI Clip Studio</span>
          <h1 className="display mt-4 text-4xl font-extrabold leading-[0.95] sm:text-6xl">
            What are we <span className="serif-i text-[1.1em]">clipping</span> today?
          </h1>
          <p className="mt-3 max-w-xl text-base opacity-80">
            Drop a YouTube, Instagram, X or Facebook link. We find the moments worth posting, caption them, and get them ready to schedule.
          </p>

          <div className="mt-6 flex flex-col gap-3 rounded-[26px] border-2 border-ink bg-paper p-2.5 shadow-[5px_5px_0_#17130f] sm:flex-row sm:items-center">
            <div className="flex flex-1 items-center gap-3 pl-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border-2 border-ink bg-cream">
                {plat ? <PlatformIcon p={plat} size={18} /> : <Wand2 size={18} />}
              </span>
              <input
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && submit()}
                placeholder="Paste a video link…"
                className="w-full bg-transparent py-3 text-base outline-none placeholder:opacity-50"
                aria-label="Video link"
              />
            </div>
            <input ref={fileRef} type="file" accept="video/mp4,video/quicktime,video/webm" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
            <button className="btn btn-ghost" onClick={() => fileRef.current?.click()} disabled={uploading || busy}>
              {uploading ? <Loader2 className="animate-spin" size={16} /> : <UploadCloud size={16} />} Upload
            </button>
            <button className="btn btn-tomato !px-6" onClick={() => submit()} disabled={busy || uploading}>
              {busy ? <Loader2 className="animate-spin" size={16} /> : <ArrowRight size={16} />} Generate clips
            </button>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {PLATFORM_KEYS.slice(0, 4).map((p) => (
              <span key={p} className={`transition-transform ${plat === p ? "scale-125" : "opacity-60"}`}><PlatformBadge p={p} size={28} /></span>
            ))}
            <span className="mx-2 h-5 w-0.5 bg-ink/30" />
            <span className="label !opacity-80">Try a sample:</span>
            {SAMPLES.map((s) => (
              <button key={s.url} className="chip hover:bg-ink hover:text-cream" onClick={() => { setUrl(s.url); }}>{s.label}</button>
            ))}
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-[1fr_auto_auto]">
            <div>
              <div className="label mb-1.5">Find moments about (optional)</div>
              <input className="input" value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder='e.g. "career advice", "funny stories", "pricing"' />
            </div>
            <div>
              <div className="label mb-1.5">Clip length</div>
              <div className="flex gap-1.5">
                {["15-30", "30-60", "60-90"].map((l) => (
                  <button key={l} onClick={() => setLen(l)} className={`chip !px-3 !py-2 ${len === l ? "!bg-ink !text-cream" : ""}`}>{l}s</button>
                ))}
              </div>
            </div>
            <div>
              <div className="label mb-1.5">How many clips</div>
              <div className="flex gap-1.5">
                {[3, 6, 10].map((n) => (
                  <button key={n} onClick={() => setCount(n)} className={`chip !px-3 !py-2 ${count === n ? "!bg-ink !text-cream" : ""}`}>{n}</button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="mb-4 mt-12 flex items-end justify-between">
        <h2 className="display text-3xl font-extrabold">Recent projects</h2>
        <button className="label underline" onClick={reload}>Refresh</button>
      </div>
      {loading ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => <div key={i} className="card-flat h-56 animate-pulse" />)}
        </div>
      ) : !data?.length ? (
        <Empty title="No projects yet" sub="Paste a link above — your first clips will be ready in under a minute." />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {data.map((p) => (
            <div key={p.id} className="card lift group relative overflow-hidden">
              <Link href={`/app/projects/${p.id}`} className="block">
                <div className="relative aspect-video overflow-hidden border-b-2 border-ink bg-ink2">
                  {p.thumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.thumbnail} alt="" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110" />
                  ) : (
                    <div className="h-full w-full bg-gradient-to-br from-lilac via-pink to-butter" />
                  )}
                  <div className="absolute left-3 top-3"><PlatformBadge p={p.platform} size={30} /></div>
                  {p.status === "processing" && (
                    <div className="absolute inset-0 grid place-items-center bg-ink/60 text-cream">
                      <div className="text-center">
                        <Loader2 className="mx-auto animate-spin" />
                        <div className="mt-2 font-display text-sm font-bold">{p.stage}</div>
                      </div>
                    </div>
                  )}
                </div>
                <div className="p-4">
                  <div className="display line-clamp-2 min-h-[2.6em] text-lg font-extrabold leading-tight">{p.title}</div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="chip bg-mint">{p.clipCount} clips</span>
                    {p.topScore > 0 && <span className="chip bg-butter">Top score {p.topScore}</span>}
                    {p.durationSec > 0 && <span className="chip"><Clock size={11} /> {fmtDur(p.durationSec)}</span>}
                    {p.status === "failed" && <span className="chip bg-pink">Failed</span>}
                  </div>
                </div>
              </Link>
              <button
                aria-label="Delete project"
                onClick={async () => { await api(`/api/projects/${p.id}`, "DELETE"); toast("Project deleted"); reload(); }}
                className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full border-2 border-ink bg-paper opacity-0 transition-opacity hover:bg-pink group-hover:opacity-100"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
