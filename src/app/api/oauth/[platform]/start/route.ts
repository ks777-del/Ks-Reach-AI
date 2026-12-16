import { NextResponse } from "next/server";
import { seal } from "@/server/social/crypto";
import { PLATFORM_IDS, authorizeUrl, isConfigured, type Platform } from "@/server/social/providers";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ platform: string }> }) {
  const { platform } = await params;
  const back = (msg: string) => NextResponse.redirect(new URL(`/app/accounts?error=${encodeURIComponent(msg)}`, req.url));
  if (!PLATFORM_IDS.includes(platform as Platform)) return back("Unknown platform");
  const p = platform as Platform;
  if (!isConfigured(p)) return back(`${p} isn't set up on this server yet. Add its client ID and secret to .env.`);
  const { url, state, verifier } = authorizeUrl(p, req);
  const res = NextResponse.redirect(url);
  res.cookies.set(`oauth_${p}`, seal({ state, verifier: verifier ?? "" }, 600), { httpOnly: true, sameSite: "lax", secure: new URL(req.url).protocol === "https:" || req.headers.get("x-forwarded-proto") === "https", path: "/api/oauth", maxAge: 600 });
  return res;
}
