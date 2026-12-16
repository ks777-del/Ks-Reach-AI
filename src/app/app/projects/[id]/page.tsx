"use client";

import { AlertTriangle, ArrowLeft, Check, ExternalLink, Loader2, RefreshCw, Search } from "lucide-react";
import Link from "next/link";
import { use, useState } from "react";
import { ClipCard, type ClipRow } from "@/components/clipcard";
import { PlatformBadge } from "@/components/platforms";
import { api, toast, useApi } from "@/components/ui";
import { fmtDur } from "@/lib/captions";

type Project = {
  id: string; title: string; author: string; platform: string; thumbnail: string; status: string; stage: string; progress: number;
  durationSec: number; sourceUrl: string; prompt: string; transcriptSource: string; error: string;
};

const STAGES = ["Fetching your video", "Transcribing every word", "Hunting for viral moments", "Scoring hooks, pacing & emotion", "Styling subtitles"];

export default function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [processing, setProcessing] = useState(true);
  const { data, reload, loading, error } = useApi<{ project: Project; clips: ClipRow[] }>(`/api/projects/${id}`, { interval: processing ? 1000 : 0 });
  const [prompt, setPrompt] = useState<string | null>(null);
  const [sort, setSort] = useState<"score" | "time">("score");

  const p = data?.project;
  const isProc = p ? p.status === "processing" || p.status === "queued" : true;
  if (processing !== isProc && p) setProcessing(isProc);

  if (loading) return <div className="card-flat h-96 animate-pulse" />;
  if (error || !p) return <div className="card p-8">Project not found. <Link className="underline" href="/app">Back to studio</Link></div>;

  const clips = [...(data?.clips ?? [])].sort((a, b) => (sort === "score" ? b.score - a.score : a.start - b.start));
  const stageIdx = Math.max(0, STAGES.indexOf(p.stage));

  async function rerun() {
    try {
      await api(`/api/projects/${id}`, "POST", { prompt: prompt ?? p?.prompt ?? "" });
      setProcessing(true);
      reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Failed", "err");
    }
  }

  return (
    <div>
      <Link href="/app" className="chip mb-5 hover:bg-butter"><ArrowLeft size={13} /> Studio</Link>

      <div className="card flex flex-col gap-5 overflow-hidden p-4 sm:flex-row sm:p-5">
        <div className="relative aspect-video w-full shrink-0 overflow-hidden rounded-2xl border-2 border-ink bg-ink2 sm:w-72">
          {p.thumbnail ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.thumbnail} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-lilac via-pink to-butter" />
          )}
          <div className="absolute left-2 top-2"><PlatformBadge p={p.platform} size={30} /></div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="label">{p.author || "Source video"}</div>
          <h1 className="display text-2xl font-extrabold leading-tight sm:text-3xl">{p.title}</h1>
          <div className="mt-3 flex flex-wrap gap-2">
            {p.durationSec > 0 && <span className="chip">{fmtDur(p.durationSec)} source</span>}
            <span className="chip bg-mint">{clips.length} clips</span>
            {p.prompt && <span className="chip bg-lilac">Prompt: {p.prompt}</span>}
            <a href={p.sourceUrl} target="_blank" rel="noreferrer" className="chip hover:bg-butter"><ExternalLink size={11} /> Original</a>
          </div>
        </div>
      </div>

      {isProc ? (
        <div className="card relative mt-8 overflow-hidden p-8 sm:p-12">
          <div className="pointer-events-none absolute -right-10 -top-10 h-56 w-56 animate-[blob_8s_ease-in-out_infinite] bg-butter" />
          <div className="relative mx-auto max-w-xl text-center">
            <div className="mx-auto mb-5 grid h-20 w-20 animate-[wiggle_1.2s_ease-in-out_infinite] place-items-center rounded-3xl border-2 border-ink bg-tomato text-white shadow-[4px_4px_0_#17130f]">
              <Loader2 size={34} className="animate-spin" />
            </div>
            <h2 className="display text-3xl font-extrabold">{p.stage}…</h2>
            <p className="mt-1 text-sm opacity-70">Hang tight — this usually takes under a minute.</p>
            <div className="mt-6 h-5 overflow-hidden rounded-full border-2 border-ink bg-cream">
              <div className="relative h-full bg-tomato transition-all duration-700" style={{ width: `${Math.max(6, p.progress)}%` }}>
                <div className="shimmer absolute inset-0" />
              </div>
            </div>
            <ol className="mt-6 grid gap-2 text-left">
              {STAGES.map((s, i) => (
                <li key={s} className={`flex items-center gap-3 rounded-xl border-2 px-3 py-2 text-sm font-semibold ${i < stageIdx ? "border-ink bg-mint" : i === stageIdx ? "border-ink bg-butter" : "border-ink/20 opacity-50"}`}>
                  <span className="grid h-6 w-6 place-items-center rounded-full border-2 border-ink bg-paper">
                    {i < stageIdx ? <Check size={13} /> : i === stageIdx ? <Loader2 size={13} className="animate-spin" /> : i + 1}
                  </span>
                  {s}
                </li>
              ))}
            </ol>
          </div>
        </div>
      ) : p.status === "failed" ? (
        <div className="card mt-8 flex flex-col items-center gap-3 bg-pink p-10 text-center">
          <AlertTriangle size={32} />
          <h2 className="display text-2xl font-extrabold">We couldn&apos;t process that link</h2>
          <p className="max-w-md text-sm">{p.error || "Unknown error"}</p>
          <Link href="/app" className="btn btn-ink">Try another link</Link>
        </div>
      ) : (
        <>
          {p.transcriptSource !== "captions" && p.transcriptSource !== "whisper" && (
            <div className="mt-6 flex items-start gap-3 rounded-2xl border-2 border-ink bg-butter p-4 text-sm">
              <AlertTriangle size={18} className="mt-0.5 shrink-0" />
              <div>
                <b>{p.transcriptSource === "post-text" ? "Captions built from the post text." : "No spoken captions were found for this source."}</b>{" "}
                {p.transcriptSource === "post-text"
                  ? "Social posts don't expose audio, so we timed the post's own text. Fine-tune it in the editor's Transcript tab."
                  : "Clips are evenly spaced. Set WHISPER_API_KEY (or WHISPER_BASE_URL) so uploads and downloadable links get a real word-level transcript, or paste your script into the editor's Transcript tab."}
              </div>
            </div>
          )}

          <div className="mb-5 mt-8 flex flex-wrap items-end justify-between gap-4">
            <h2 className="display text-3xl font-extrabold">Your clips</h2>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex rounded-full border-2 border-ink bg-paper p-0.5">
                {(["score", "time"] as const).map((s) => (
                  <button key={s} onClick={() => setSort(s)} className={`rounded-full px-3 py-1 text-sm font-bold ${sort === s ? "bg-ink text-cream" : ""}`}>
                    {s === "score" ? "Viral score" : "Timeline"}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 rounded-full border-2 border-ink bg-paper py-1 pl-3 pr-1">
                <Search size={14} className="opacity-60" />
                <input
                  value={prompt ?? p.prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && rerun()}
                  placeholder="Re-clip: find moments about…"
                  className="w-52 bg-transparent text-sm outline-none"
                />
                <button onClick={rerun} className="btn btn-sm btn-tomato"><RefreshCw size={13} /> Re-clip</button>
              </div>
            </div>
          </div>

          {!clips.length ? (
            <div className="card-flat p-10 text-center">No strong moments found — try a different prompt or a longer clip range.</div>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {clips.map((c, i) => (
                <ClipCard
                  key={c.id}
                  clip={c}
                  thumbnail={p.thumbnail}
                  subtitle={`#${i + 1} · ${Math.floor(c.start / 60)}:${String(Math.floor(c.start % 60)).padStart(2, "0")} in source`}
                  onDelete={async () => { await api(`/api/clips/${c.id}`, "DELETE"); toast("Clip deleted"); reload(); }}
                  onFav={async () => { await api(`/api/clips/${c.id}`, "PATCH", { favorite: !c.favorite }); reload(); }}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
