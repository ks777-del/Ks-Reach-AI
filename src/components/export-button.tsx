"use client";

import { Download, Film, Loader2, RotateCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api, toast } from "@/components/ui";

type R = { id: string; status: "queued" | "rendering" | "done" | "failed"; stage: string; progress: number; error: string; createdAt: string };

/** Queues a server-side MP4 render (captions burned in, cropped to the chosen aspect) and shows live progress. */
export function ExportButton({
  clipId,
  rev,
  clipUpdatedAt,
  beforeExport,
}: {
  clipId: string;
  /** bumps on every edit in this session */
  rev: number;
  /** server timestamp of the last saved edit when the page loaded */
  clipUpdatedAt: string;
  beforeExport: () => Promise<void>;
}) {
  const [r, setR] = useState<R | null>(null);
  const [busy, setBusy] = useState(false);
  const [noWorker, setNoWorker] = useState(false);
  const [revAtExport, setRevAtExport] = useState<number | null>(null);

  const active = r?.status === "queued" || r?.status === "rendering";
  const rid = r?.id;

  // resume whatever the latest export is (survives reloads)
  useEffect(() => {
    let dead = false;
    fetch(`/api/clips/${clipId}/render`, { cache: "no-store" })
      .then((x) => x.json())
      .then((j: { render: R | null; workers?: number | null }) => {
        if (dead) return;
        setR(j.render);
        setNoWorker(j.render?.status === "queued" && j.workers === 0);
      })
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, [clipId]);

  // poll while a render is in flight
  useEffect(() => {
    if (!active || !rid) return;
    let dead = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const j = (await (await fetch(`/api/renders/${rid}`, { cache: "no-store" })).json()) as R & { workers?: number | null };
        if (dead) return;
        setR(j);
        setNoWorker(j.status === "queued" && j.workers === 0);
        if (j.status === "done") toast("MP4 is ready to download");
        if (j.status === "failed") toast(j.error || "Render failed", "err");
        if (j.status === "queued" || j.status === "rendering") timer = setTimeout(tick, 1200);
      } catch {
        if (!dead) timer = setTimeout(tick, 3000);
      }
    };
    timer = setTimeout(tick, 1000);
    return () => {
      dead = true;
      clearTimeout(timer);
    };
  }, [active, rid]);

  const start = useCallback(async () => {
    setBusy(true);
    try {
      await beforeExport(); // make sure the latest edits are saved before we freeze them
      const j = await api<{ id: string; workers?: number | null }>(`/api/clips/${clipId}/render`, "POST");
      setRevAtExport(rev);
      setR({ id: j.id, status: "queued", stage: "Queued", progress: 0, error: "", createdAt: new Date().toISOString() });
      setNoWorker(j.workers === 0);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't start the export", "err");
    } finally {
      setBusy(false);
    }
  }, [beforeExport, clipId, rev]);

  const stale =
    r?.status === "done" &&
    ((revAtExport !== null && rev > revAtExport) || (revAtExport === null && new Date(r.createdAt) < new Date(clipUpdatedAt)));

  if (active) {
    return (
      <span className="inline-flex flex-col items-end gap-0.5">
        <button className="btn btn-sm btn-ghost" disabled>
          <Loader2 size={13} className="animate-spin" /> {r!.status === "queued" ? "Queued" : `Rendering ${r!.progress}%`}
        </button>
        {noWorker && <span className="max-w-60 text-right text-[11px] leading-tight text-tomato">No render worker is running — start it with <code>npm run worker</code>.</span>}
      </span>
    );
  }

  if (r?.status === "done") {
    return (
      <span className="inline-flex items-center gap-2">
        <a className="btn btn-sm btn-tomato" href={`/api/renders/${r.id}/file?download=1`} download>
          <Download size={13} /> MP4
        </a>
        <button className="btn btn-sm btn-ghost" onClick={start} disabled={busy} title={stale ? "You've edited the clip since this export" : "Render again"}>
          <RotateCw size={13} /> {stale ? "Re-export (edited)" : "Re-export"}
        </button>
      </span>
    );
  }

  return (
    <button className="btn btn-sm btn-tomato" onClick={start} disabled={busy} title={r?.status === "failed" ? r.error : "Render a captioned MP4 on the server"}>
      {busy ? <Loader2 size={13} className="animate-spin" /> : <Film size={13} />} {r?.status === "failed" ? "Retry export" : "Export MP4"}
    </button>
  );
}
