import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { socialAccounts } from "@/db/schema";
import { encrypt, unseal } from "@/server/social/crypto";
import { PLATFORM_IDS, completeOAuth, isConfigured, type Platform } from "@/server/social/providers";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ platform: string }> }) {
  const { platform } = await params;
  const url = new URL(req.url);
  const back = (q: string) => {
    const r = NextResponse.redirect(new URL(`/app/accounts?${q}`, req.url));
    r.cookies.set(`oauth_${platform}`, "", { path: "/api/oauth", maxAge: 0 });
    return r;
  };
  const fail = (m: string) => back(`error=${encodeURIComponent(m)}`);
  if (!PLATFORM_IDS.includes(platform as Platform) || !isConfigured(platform as Platform)) return fail("Unknown or unconfigured platform");
  const p = platform as Platform;

  const denied = url.searchParams.get("error_description") || url.searchParams.get("error") || url.searchParams.get("error_reason");
  if (denied) return fail(`${p} sign-in was cancelled or refused: ${denied}`);

  const cookie = req.headers.get("cookie")?.split(/;\s*/).find((c) => c.startsWith(`oauth_${p}=`))?.slice(`oauth_${p}=`.length);
  const saved = unseal<{ state: string; verifier: string }>(cookie ? decodeURIComponent(cookie) : undefined);
  const code = url.searchParams.get("code");
  if (!saved || !code || saved.state !== url.searchParams.get("state")) return fail("The sign-in session expired or didn't match. Please try connecting again.");

  try {
    const drafts = await completeOAuth(p, code, saved.verifier || undefined, req);
    for (const d of drafts) {
      const values = {
        platform: d.platform, externalId: d.externalId, handle: d.handle, displayName: d.displayName, avatar: d.avatar,
        accessToken: encrypt(d.accessToken), refreshToken: encrypt(d.refreshToken), expiresAt: d.expiresAt, scopes: d.scopes, meta: d.meta, status: "connected", connectedAt: new Date(),
      };
      const [existing] = await db.select({ id: socialAccounts.id }).from(socialAccounts).where(and(eq(socialAccounts.platform, d.platform), eq(socialAccounts.externalId, d.externalId)));
      if (existing) await db.update(socialAccounts).set(values).where(eq(socialAccounts.id, existing.id));
      else await db.insert(socialAccounts).values(values);
    }
    return back(`connected=${p}&n=${drafts.length}`);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Couldn't finish connecting");
  }
}
