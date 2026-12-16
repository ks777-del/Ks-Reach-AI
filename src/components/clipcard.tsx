"use client";

import { CalendarPlus, Heart, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import type { CaptionStyle, ClipEdit, ClipWord } from "@/lib/captions";
import { effectiveDuration, fmtDur } from "@/lib/captions";
import { ClipThumb } from "./stage";
import { ScoreRing } from "./ui";

export type ClipRow = {
  id: string; projectId: string; title: string; reason: string; start: number; end: number; score: number;
  words: ClipWord[]; style: CaptionStyle; edit: ClipEdit; hashtags: string[]; favorite: boolean;
  breakdown: { hook: number; pacing: number; engagement: number; emotion: number };
};

export function ClipCard({
  clip, thumbnail, onDelete, onFav, subtitle,
}: {
  clip: ClipRow; thumbnail: string; onDelete?: () => void; onFav?: () => void; subtitle?: string;
}) {
  const dur = effectiveDuration(clip.start, clip.end, clip.words);
  return (
    <div className="card lift group flex flex-col overflow-hidden">
      <Link href={`/app/clips/${clip.id}`} className="relative block border-b-2 border-ink bg-ink">
        <div className="mx-auto max-w-[240px] py-0">
          <ClipThumb thumbnail={thumbnail} seed={clip.id} edit={{ ...clip.edit, aspect: "9:16" }} style={clip.style} words={clip.words} start={clip.start} end={clip.end} />
        </div>
        <div className="absolute left-3 top-3"><ScoreRing score={clip.score} size={52} /></div>
        <span className="chip absolute bottom-3 right-3 bg-paper">{fmtDur(dur)}</span>
        <div className="absolute inset-0 grid place-items-center bg-ink/0 opacity-0 transition-all group-hover:bg-ink/35 group-hover:opacity-100">
          <span className="btn btn-sm"><Pencil size={14} /> Open editor</span>
        </div>
      </Link>
      <div className="flex flex-1 flex-col gap-2 p-4">
        {subtitle && <div className="label">{subtitle}</div>}
        <div className="display line-clamp-2 text-lg font-extrabold leading-tight">{clip.title}</div>
        <p className="line-clamp-2 text-xs opacity-70">{clip.reason}</p>
        <div className="grid grid-cols-4 gap-1.5 pt-1">
          {(["hook", "pacing", "engagement", "emotion"] as const).map((k) => (
            <div key={k} title={`${k}: ${clip.breakdown[k]}`}>
              <div className="h-1.5 overflow-hidden rounded-full border border-ink bg-cream">
                <div className="h-full bg-tomato" style={{ width: `${clip.breakdown[k]}%` }} />
              </div>
              <div className="mt-0.5 text-center font-mono text-[9px] uppercase opacity-60">{k.slice(0, 4)}</div>
            </div>
          ))}
        </div>
        <div className="mt-auto flex items-center gap-2 pt-2">
          <Link href={`/app/clips/${clip.id}`} className="btn btn-sm flex-1"><Pencil size={13} /> Edit</Link>
          <Link href={`/app/clips/${clip.id}?tab=publish`} className="btn btn-sm btn-ghost flex-1"><CalendarPlus size={13} /> Schedule</Link>
          {onFav && (
            <button onClick={onFav} aria-label="Favorite" className={`grid h-9 w-9 place-items-center rounded-full border-2 border-ink ${clip.favorite ? "bg-pink" : "bg-paper"}`}>
              <Heart size={14} fill={clip.favorite ? "currentColor" : "none"} />
            </button>
          )}
          {onDelete && (
            <button onClick={onDelete} aria-label="Delete clip" className="grid h-9 w-9 place-items-center rounded-full border-2 border-ink bg-paper hover:bg-pink">
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
