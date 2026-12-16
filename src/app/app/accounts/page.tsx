"use client";

import { AlertTriangle, ExternalLink, Plug, Trash2, Unplug } from "lucide-react";
import { useEffect } from "react";
import { PLATFORMS, PLATFORM_KEYS, PlatformBadge, PlatformIcon } from "@/components/platforms";
import { api, toast, useApi } from "@/components/ui";

type Account = { id: string; platform: string; handle: string; displayName: string; avatar: string; status: string; expiresAt: string | null; connectedAt: string };
type Provider = { platform: string; configured: boolean; envVars: string[]; redirectUri: string; setupUrl: string };

const NOTES: Record<string, string> = {
  youtube: "New Google apps can only upload private videos until Google verifies the app (set YOUTUBE_PRIVACY=private|unlisted to match).",
  instagram: "Needs a Business/Creator account linked to a Facebook Page, a Meta app with Instagram permissions approved, and PUBLIC_BASE_URL set to a public https address.",
  facebook: "Posts to Pages you manage. Meta app review is required for other people's Pages.",
  tiktok: "Until TikTok audits your app, posts can only be private (the app handles this automatically).",
  x: "Posting video needs an X developer plan with write access.",
  linkedin: "Needs the Share on LinkedIn product. Posts go to your personal profile.",
};

export default function Accounts() {
  const { data, reload } = useApi<Account[]>("/api/accounts");
  const providers = useApi<Provider[]>("/api/social/providers");

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("connected")) toast(`${PLATFORMS[q.get("connected") as keyof typeof PLATFORMS]?.label ?? "Account"} connected (${q.get("n") ?? 1})`);
    if (q.get("error")) toast(q.get("error")!, "err");
    if (q.size) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  return (
    <div>
      <h1 className="display text-4xl font-extrabold sm:text-5xl">Connected <span className="serif-i">accounts</span></h1>
      <p className="mt-1 max-w-2xl text-sm opacity-70">Sign in to each platform once. Scheduled clips are then uploaded to your real channel by the worker.</p>

      <div className="mt-8 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {PLATFORM_KEYS.map((p) => {
          const accs = (data ?? []).filter((a) => a.platform === p);
          const prov = providers.data?.find((x) => x.platform === p);
          return (
            <div key={p} className="card lift overflow-hidden">
              <div className="flex items-center gap-3 border-b-2 border-ink p-4" style={{ background: PLATFORMS[p].color, color: PLATFORMS[p].fg }}>
                <PlatformIcon p={p} size={30} />
                <div className="display text-xl font-extrabold">{PLATFORMS[p].label}</div>
              </div>
              <div className="space-y-2 p-4">
                {accs.map((a) => {
                  const live = a.status === "connected";
                  return (
                    <div key={a.id} className="flex items-center gap-2 rounded-xl border-2 border-ink bg-cream p-2">
                      {a.avatar ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={a.avatar} alt="" className="h-7 w-7 rounded-full border-2 border-ink object-cover" referrerPolicy="no-referrer" /> : <PlatformBadge p={p} size={28} />}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-bold">{a.handle}</div>
                        <div className={`text-[11px] font-semibold ${live ? "text-emerald-700" : "text-tomato"}`}>● {live ? "connected" : a.status === "expired" ? "login expired, reconnect" : a.status}</div>
                      </div>
                      {live ? (
                        <button title="Disconnect" className="grid h-8 w-8 place-items-center rounded-full border-2 border-ink bg-paper hover:bg-butter"
                          onClick={async () => { await api(`/api/accounts/${a.id}`, "PATCH", {}); reload(); }}><Unplug size={14} /></button>
                      ) : prov?.configured ? (
                        <a title="Reconnect" href={`/api/oauth/${p}/start`} className="grid h-8 w-8 place-items-center rounded-full border-2 border-ink bg-paper hover:bg-butter"><Plug size={14} /></a>
                      ) : null}
                      <button title="Remove" className="grid h-8 w-8 place-items-center rounded-full border-2 border-ink bg-paper hover:bg-pink"
                        onClick={async () => { await api(`/api/accounts/${a.id}`, "DELETE"); toast("Account removed"); reload(); }}><Trash2 size={14} /></button>
                    </div>
                  );
                })}
                {!accs.length && <p className="text-sm opacity-60">{PLATFORMS[p].tip}</p>}

                {prov?.configured ? (
                  <a className="btn btn-sm w-full" href={`/api/oauth/${p}/start`}>+ Connect {accs.length ? "another" : "account"}</a>
                ) : prov ? (
                  <div className="rounded-xl border-2 border-dashed border-ink bg-paper p-3 text-xs">
                    <div className="mb-1 flex items-center gap-1.5 font-bold"><AlertTriangle size={13} /> Not set up on this server</div>
                    <p className="opacity-80">Create a developer app, then add to <code>.env</code> and restart:</p>
                    <pre className="my-1.5 overflow-x-auto rounded-lg bg-ink p-2 text-[11px] text-paper">{prov.envVars.map((v) => `${v}=`).join("\n")}</pre>
                    <p className="opacity-80">Redirect URI to register:</p>
                    <code className="block break-all rounded bg-cream p-1.5 select-all">{prov.redirectUri}</code>
                    <a className="mt-1.5 inline-flex items-center gap-1 font-bold underline" href={prov.setupUrl.split(" ")[0]} target="_blank" rel="noreferrer">Developer console <ExternalLink size={11} /></a>
                  </div>
                ) : null}
                <p className="text-[11px] leading-snug opacity-60">{NOTES[p]}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
