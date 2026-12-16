"use client";

import {
  ArrowLeft, Captions, Download, Loader2, Pause, Play, Scissors, Send, Share2, Sparkles, Type, Volume2, VolumeX, LayoutTemplate,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AiPanel, CaptionsPanel, LayoutPanel, PublishPanel, TranscriptPanel,
} from "@/components/editor-panels";
import { ClipPlayer, type PlayerHandle } from "@/components/player";
import { Timeline } from "@/components/timeline";
import { ExportButton } from "@/components/export-button";
import { api, toast } from "@/components/ui";
import { effectiveDuration, fmtDur, fmtTime, type CaptionStyle, type ClipEdit, type ClipWord } from "@/lib/captions";
import { wordsFromSegs } from "@/server/clipper";
import type { TranscriptSeg } from "@/db/schema";

type EClip = {
  id: string; projectId: string; title: string; reason: string; start: number; end: number; score: number;
  breakdown: { hook: number; pacing: number; engagement: number; emotion: number };
  words: ClipWord[]; style: CaptionStyle; edit: ClipEdit; hashtags: string[]; updatedAt: string;
  project: { id: string; title: string; kind: string; videoRef: string; thumbnail: string; videoAspect?: number; durationSec: number; transcript: TranscriptSeg[]; sourceUrl: string };
};

const TABS = [
  { k: "captions", l: "Captions", i: Captions },
  { k: "transcript", l: "Transcript", i: Type },
  { k: "layout", l: "Layout", i: LayoutTemplate },
  { k: "ai", l: "AI Studio", i: Sparkles },
  { k: "publish", l: "Publish", i: Send },
] as const;
type Tab = (typeof TABS)[number]["k"];

function Editor({ id }: { id: string }) {
  const sp = useSearchParams();
  const [clip, setClip] = useState<EClip | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<Tab>((TABS.find((x) => x.k === sp.get("tab"))?.k as Tab) ?? "captions");
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [saving, setSaving] = useState<"idle" | "saving" | "saved">("idle");
  const [rev, setRev] = useState(0);
  const handle = useRef<PlayerHandle>(null);
  const pending = useRef<Record<string, unknown>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastT = useRef(0);
  const ctx = useRef<[number, number] | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/clips/${id}`, { cache: "no-store" });
      if (!r.ok) throw new Error("Clip not found");
      const c = (await r.json()) as EClip;
      const dur = c.project.durationSec || c.end + 45;
      ctx.current = [Math.max(0, c.start - 45), Math.min(Math.max(dur, c.end + 5), c.end + 45)];
      setClip(c);
      setT(c.start);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load");
    }
  }, [id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const flush = useCallback(async () => {
    const body = pending.current;
    pending.current = {};
    if (!Object.keys(body).length) return;
    try {
      await api(`/api/clips/${id}`, "PATCH", body);
      setSaving("saved");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't save", "err");
      setSaving("idle");
    }
  }, [id]);

  const update = useCallback(
    (p: Partial<Pick<EClip, "title" | "start" | "end" | "words" | "style" | "edit" | "hashtags">>) => {
      setClip((c) => (c ? { ...c, ...p } : c));
      Object.assign(pending.current, p);
      setRev((n) => n + 1);
      setSaving("saving");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, 600);
    },
    [flush],
  );
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); void flush(); }, [flush]);

  const allWords = useMemo(() => (clip?.project.transcript?.length ? wordsFromSegs(clip.project.transcript) : null), [clip?.project.transcript]);

  const trim = useCallback(
    (s: number, e: number) => {
      setClip((c) => {
        if (!c) return c;
        let words = c.words;
        if (allWords) {
          const inW = allWords.filter((w) => w.s >= s - 0.01 && w.e <= e + 0.05);
          words = inW.map((w) => c.words.find((o) => Math.abs(o.s - w.s) < 0.02) ?? w);
        }
        Object.assign(pending.current, { start: s, end: e, words });
        return { ...c, start: s, end: e, words };
      });
      setRev((n) => n + 1);
      setSaving("saving");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, 600);
    },
    [allWords, flush],
  );

  const onTime = useCallback((x: number) => {
    const n = performance.now();
    if (n - lastT.current > 60) {
      lastT.current = n;
      setT(x);
    }
  }, []);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)) return;
      if (e.code === "Space") { e.preventDefault(); handle.current?.toggle(); }
      if (e.key === "ArrowLeft") handle.current?.seek(Math.max(clip?.start ?? 0, (handle.current?.getTime() ?? 0) - 0.5));
      if (e.key === "ArrowRight") handle.current?.seek(Math.min((clip?.end ?? 1) - 0.1, (handle.current?.getTime() ?? 0) + 0.5));
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [clip?.start, clip?.end]);

  if (err) return <div className="card p-8">{err}. <Link href="/app" className="underline">Back to studio</Link></div>;
  if (!clip || !ctx.current)
    return <div className="grid h-[60vh] place-items-center"><Loader2 className="animate-spin" size={32} /></div>;

  const dur = effectiveDuration(clip.start, clip.end, clip.words);
  const stageW =
    clip.edit.aspect === "9:16" ? "min(100%, calc(66vh * 0.5625))" : clip.edit.aspect === "1:1" ? "min(100%, 62vh)" : "100%";

  const split = async () => {
    const at = handle.current?.getTime() ?? t;
    try {
      await flush();
      const r = await api<{ id: string }>(`/api/clips/${id}`, "POST", { at });
      toast("Clip split — Part 2 saved to your library");
      await load();
      void r;
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't split", "err");
    }
  };

  const share = () => {
    navigator.clipboard.writeText(`${location.origin}/s/${id}`);
    toast("Public share link copied");
  };

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Link href={`/app/projects/${clip.projectId}`} className="chip hover:bg-butter"><ArrowLeft size={13} /> Clips</Link>
        <input
          value={clip.title}
          onChange={(e) => update({ title: e.target.value })}
          className="display min-w-0 flex-1 bg-transparent text-2xl font-extrabold outline-none focus:underline focus:decoration-tomato focus:decoration-4 sm:text-3xl"
          aria-label="Clip title"
        />
        <span className="chip bg-paper font-mono">{saving === "saving" ? "Saving…" : saving === "saved" ? "✓ Saved" : "Autosave on"}</span>
        <a className="btn btn-sm btn-ghost" href={`/api/clips/${id}/subtitles?format=srt`}><Download size={13} /> .SRT</a>
        <a className="btn btn-sm btn-ghost" href={`/api/clips/${id}/subtitles?format=vtt`}><Download size={13} /> .VTT</a>
        <ExportButton clipId={clip.id} rev={rev} clipUpdatedAt={clip.updatedAt} beforeExport={flush} />
        <button className="btn btn-sm" onClick={share}><Share2 size={13} /> Share</button>
        <button className="btn btn-sm btn-tomato" onClick={() => setTab("publish")}><Send size={13} /> Schedule</button>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_450px]">
        <div className="space-y-5">
          <div
            className="panel-dark relative grid place-items-center overflow-hidden p-5 sm:p-8"
            style={{ backgroundImage: "radial-gradient(#ffffff14 1.5px, transparent 1.5px)", backgroundSize: "22px 22px" }}
          >
            <div style={{ width: stageW }} className="rounded-[18px] shadow-[0_0_0_3px_#F3ECE0,8px_8px_0_3px_#FF5A36] transition-all duration-500">
              <ClipPlayer
                project={{ kind: clip.project.kind, videoRef: clip.project.videoRef, thumbnail: clip.project.thumbnail, videoAspect: clip.project.videoAspect }}
                clip={{ id: clip.id, start: clip.start, end: clip.end, words: clip.words, style: clip.style, edit: clip.edit }}
                handleRef={handle}
                onTime={onTime}
                onPlaying={setPlaying}
                muted={muted}
                className="overflow-hidden rounded-[16px]"
              />
            </div>
            <div className="mt-6 flex w-full max-w-xl flex-wrap items-center justify-center gap-3">
              <button className="btn btn-sm" onClick={() => handle.current?.toggle()}>
                {playing ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />} {playing ? "Pause" : "Play"}
              </button>
              <span className="rounded-full border-2 border-cream/30 px-3 py-1 font-mono text-xs text-cream">
                {fmtTime(Math.max(0, t - clip.start))} / {fmtDur(dur)}
              </span>
              <button className="btn btn-sm btn-ghost" onClick={() => setMuted((m) => !m)} aria-label="Toggle sound">{muted ? <VolumeX size={14} /> : <Volume2 size={14} />}</button>
              <button className="btn btn-sm btn-ghost" onClick={split} title="Split the clip at the playhead"><Scissors size={14} /> Split at playhead</button>
            </div>
          </div>

          <div className="card p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="display text-xl font-extrabold">Cut &amp; trim</h3>
              <span className="chip bg-butter">{fmtDur(dur)} final</span>
            </div>
            <Timeline
              ctx={ctx.current}
              start={clip.start}
              end={clip.end}
              t={t}
              words={clip.words}
              onTrim={(s, e) => { trim(s, e); handle.current?.seek(Math.max(s, Math.min(e - 0.1, handle.current.getTime()))); }}
              onSeek={(x) => handle.current?.seek(x)}
            />
            <p className="mt-3 text-xs opacity-60">
              Tip: switch to the <b>Transcript</b> tab and click words to cut them — like editing a doc. <kbd className="rounded border border-ink px-1">Space</kbd> plays, <kbd className="rounded border border-ink px-1">←</kbd><kbd className="rounded border border-ink px-1">→</kbd> nudges.
            </p>
          </div>
        </div>

        <aside className="card flex h-fit flex-col overflow-hidden xl:sticky xl:top-6 xl:max-h-[calc(100vh-3rem)]">
          <div className="flex shrink-0 gap-1 overflow-x-auto border-b-2 border-ink bg-cream p-2">
            {TABS.map((x) => (
              <button
                key={x.k}
                onClick={() => setTab(x.k)}
                className={`flex shrink-0 items-center gap-1.5 rounded-xl border-2 px-3 py-2 text-sm font-bold transition-all ${tab === x.k ? "border-ink bg-ink text-cream shadow-[2px_2px_0_#FF5A36]" : "border-transparent hover:border-ink hover:bg-butter"}`}
              >
                <x.i size={14} /> {x.l}
              </button>
            ))}
          </div>
          <div className="scroll-thin overflow-y-auto p-4">
            {tab === "captions" && (
              <CaptionsPanel
                style={clip.style}
                presetId={clip.edit.presetId}
                onStyle={(s, pid) => update({ style: s, edit: { ...clip.edit, presetId: pid } })}
              />
            )}
            {tab === "transcript" && (
              <TranscriptPanel words={clip.words} t={t} start={clip.start} end={clip.end} onWords={(w) => update({ words: w })} onSeek={(x) => handle.current?.seek(x)} />
            )}
            {tab === "layout" && <LayoutPanel clipId={clip.id} edit={clip.edit} onEdit={(p) => update({ edit: { ...clip.edit, ...p } })} />}
            {tab === "ai" && (
              <AiPanel
                clipId={clip.id} title={clip.title} hashtags={clip.hashtags} reason={clip.reason} score={clip.score} breakdown={clip.breakdown} words={clip.words}
                onTitle={(x) => update({ title: x })}
                onHook={(x) => update({ edit: { ...clip.edit, hookText: x, hookEnabled: true } })}
                onTags={(x) => update({ hashtags: x })}
              />
            )}
            {tab === "publish" && <PublishPanel clipId={clip.id} hashtags={clip.hashtags} />}
          </div>
        </aside>
      </div>
    </div>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <Suspense fallback={<div className="grid h-[60vh] place-items-center"><Loader2 className="animate-spin" size={32} /></div>}>
      <Editor id={id} />
    </Suspense>
  );
}
