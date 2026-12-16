"use client";

import { X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

export function Logo({ size = 36, text = true, light = false }: { size?: number; text?: boolean; light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span
        className="relative grid place-items-center border-2 border-ink bg-tomato"
        style={{ width: size, height: size, borderRadius: size * 0.32, boxShadow: "2px 2px 0 #17130f" }}
      >
        <svg width={size * 0.55} height={size * 0.55} viewBox="0 0 24 24" fill="none">
          <path d="M5 3v18" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M19 3 9 12l10 9" stroke="#FFD23F" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      {text && (
        <span className={`display text-[1.18rem] font-extrabold leading-none ${light ? "text-cream" : "text-ink"}`}>
          KS REACH<span className="serif-i ml-1 text-[1.35rem] font-normal text-tomato">AI</span>
        </span>
      )}
    </span>
  );
}

export function scoreColor(s: number) {
  return s >= 85 ? "#17B26A" : s >= 70 ? "#FFB020" : s >= 55 ? "#FF7A45" : "#E5484D";
}

export function ScoreRing({ score, size = 56 }: { score: number; size?: number }) {
  const r = size / 2 - 5;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative grid place-items-center rounded-full border-2 border-ink bg-paper" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="absolute -rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#17130f14" strokeWidth={5} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={scoreColor(score)}
          strokeWidth={5}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - score / 100)}
          style={{ transition: "stroke-dashoffset 1s cubic-bezier(.2,.8,.2,1)" }}
        />
      </svg>
      <span className="display text-[0.95rem] font-extrabold leading-none" style={{ fontSize: size * 0.3 }}>
        {score}
      </span>
    </div>
  );
}

/* ---------- data hook ---------- */
export function useApi<T>(url: string | null, opts?: { interval?: number }) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const alive = useRef(true);
  const reload = useCallback(async () => {
    if (!url) return;
    try {
      const r = await fetch(url, { cache: "no-store" });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `Request failed (${r.status})`);
      const j = (await r.json()) as T;
      if (alive.current) {
        setData(j);
        setError(null);
      }
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      if (alive.current) setLoading(false);
    }
  }, [url]);
  useEffect(() => {
    alive.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
    const id = opts?.interval ? setInterval(reload, opts.interval) : undefined;
    return () => {
      alive.current = false;
      if (id) clearInterval(id);
    };
  }, [reload, opts?.interval]);
  return { data, error, loading, reload, setData };
}

export async function api<T = unknown>(url: string, method: string, body?: unknown): Promise<T> {
  const r = await fetch(url, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error ?? `Request failed (${r.status})`);
  return j as T;
}

/* ---------- toasts ---------- */
type ToastMsg = { id: number; text: string; kind: "ok" | "err" };
export function toast(text: string, kind: "ok" | "err" = "ok") {
  window.dispatchEvent(new CustomEvent("ks-toast", { detail: { text, kind } }));
}
export function Toaster() {
  const [list, setList] = useState<ToastMsg[]>([]);
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent).detail as { text: string; kind: "ok" | "err" };
      const id = Date.now() + Math.random();
      setList((l) => [...l, { id, ...d }]);
      setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), 3800);
    };
    window.addEventListener("ks-toast", on);
    return () => window.removeEventListener("ks-toast", on);
  }, []);
  return (
    <div className="pointer-events-none fixed bottom-5 right-5 z-[100] flex flex-col gap-2">
      {list.map((t) => (
        <div
          key={t.id}
          className="animate-rise pointer-events-auto max-w-sm rounded-2xl border-2 border-ink px-4 py-3 text-sm font-semibold shadow-[4px_4px_0_#17130f]"
          style={{ background: t.kind === "ok" ? "#A8E6C3" : "#FFB3D1" }}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center p-4" role="dialog" aria-modal>
      <div className="absolute inset-0 bg-ink/50 backdrop-blur-sm" onClick={onClose} />
      <div className={`card animate-rise relative max-h-[90vh] w-full overflow-auto p-6 ${wide ? "max-w-3xl" : "max-w-md"}`}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="display text-2xl font-extrabold">{title}</h3>
          <button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full border-2 border-ink hover:bg-butter" aria-label="Close">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Empty({ title, sub, action }: { title: string; sub: string; action?: ReactNode }) {
  return (
    <div className="card-flat grid place-items-center gap-3 border-dashed px-6 py-14 text-center">
      <div className="display text-2xl font-extrabold">{title}</div>
      <p className="max-w-sm text-sm opacity-70">{sub}</p>
      {action}
    </div>
  );
}
