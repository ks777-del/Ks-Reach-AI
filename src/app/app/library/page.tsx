"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ClipCard, type ClipRow } from "@/components/clipcard";
import { Empty, api, toast, useApi } from "@/components/ui";

type Row = ClipRow & { project: { id: string; thumbnail: string; title: string } };

export default function Library() {
  const { data, reload, loading } = useApi<Row[]>("/api/clips");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"new" | "score">("score");
  const [favOnly, setFavOnly] = useState(false);
  const list = useMemo(
    () =>
      (data ?? [])
        .filter((c) => (!favOnly || c.favorite) && (c.title + c.project.title).toLowerCase().includes(q.toLowerCase()))
        .sort((a, b) => (sort === "score" ? b.score - a.score : 0)),
    [data, q, sort, favOnly],
  );
  return (
    <div>
      <h1 className="display text-4xl font-extrabold sm:text-5xl">Clip <span className="serif-i">library</span></h1>
      <p className="mt-1 text-sm opacity-70">Every clip you&apos;ve generated, ready to edit, schedule or share.</p>
      <div className="my-6 flex flex-wrap items-center gap-3">
        <input className="input max-w-xs" placeholder="Search clips…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="flex rounded-full border-2 border-ink bg-paper p-0.5">
          {(["score", "new"] as const).map((s) => (
            <button key={s} onClick={() => setSort(s)} className={`rounded-full px-3 py-1 text-sm font-bold ${sort === s ? "bg-ink text-cream" : ""}`}>{s === "score" ? "Top score" : "Newest"}</button>
          ))}
        </div>
        <button onClick={() => setFavOnly((v) => !v)} className={`chip !px-3 !py-2 ${favOnly ? "!bg-pink" : ""}`}>♥ Favorites</button>
        <span className="label ml-auto">{list.length} clips</span>
      </div>
      {loading ? (
        <div className="card-flat h-72 animate-pulse" />
      ) : !list.length ? (
        <Empty title="Nothing here yet" sub="Generate clips from a video link and they'll show up here." action={<Link className="btn btn-ink" href="/app">Go to Studio</Link>} />
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {list.map((c) => (
            <ClipCard
              key={c.id}
              clip={c}
              thumbnail={c.project.thumbnail}
              subtitle={c.project.title.slice(0, 40)}
              onDelete={async () => { await api(`/api/clips/${c.id}`, "DELETE"); toast("Clip deleted"); reload(); }}
              onFav={async () => { await api(`/api/clips/${c.id}`, "PATCH", { favorite: !c.favorite }); reload(); }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
