"use client";

import { useState } from "react";

export default function Login() {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function go(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw }) });
    if (r.ok) {
      const next = new URLSearchParams(location.search).get("next") || "/app";
      location.href = next.startsWith("/") && !next.startsWith("//") ? next : "/app";
    } else {
      setErr((await r.json().catch(() => ({}))).error || "Couldn't sign in");
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center p-6">
      <form onSubmit={go} className="card w-full max-w-sm space-y-4 p-6">
        <h1 className="display text-3xl font-extrabold">KS REACH AI</h1>
        <p className="text-sm opacity-70">This workspace is password protected.</p>
        <input autoFocus type="password" className="input" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password" autoComplete="current-password" />
        {err && <p className="text-sm font-semibold text-tomato">{err}</p>}
        <button className="btn btn-tomato w-full" disabled={busy || !pw}>{busy ? "Checking…" : "Sign in"}</button>
      </form>
    </main>
  );
}
