import { createHash, randomBytes } from "node:crypto";

export type Platform = "youtube" | "instagram" | "x" | "facebook" | "tiktok" | "linkedin";
export const PLATFORM_IDS: Platform[] = ["youtube", "instagram", "x", "facebook", "tiktok", "linkedin"];

export type AccountDraft = {
  platform: Platform;
  externalId: string;
  handle: string;
  displayName: string;
  avatar: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: Date | null;
  scopes: string;
  meta: Record<string, string>;
};

export const GRAPH_VERSION = process.env.META_GRAPH_VERSION || "v23.0";
export const LINKEDIN_VERSION = process.env.LINKEDIN_API_VERSION || "202606";

const env = (...names: string[]) => names.map((n) => process.env[n]?.trim()).find(Boolean) ?? "";

type Conf = { id: string; secret: string; vars: string[]; label: string; setup: string };
export function config(p: Platform): Conf {
  switch (p) {
    case "youtube":
      return { id: env("YOUTUBE_CLIENT_ID", "GOOGLE_CLIENT_ID"), secret: env("YOUTUBE_CLIENT_SECRET", "GOOGLE_CLIENT_SECRET"), vars: ["YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET"], label: "YouTube", setup: "https://console.cloud.google.com/apis/credentials (enable YouTube Data API v3, OAuth client type “Web application”)" };
    case "x":
      return { id: env("X_CLIENT_ID"), secret: env("X_CLIENT_SECRET"), vars: ["X_CLIENT_ID", "X_CLIENT_SECRET"], label: "X", setup: "https://developer.x.com/en/portal/dashboard (User authentication settings: OAuth 2.0, Read and write)" };
    case "facebook":
    case "instagram":
      return { id: env("FACEBOOK_APP_ID", "META_APP_ID"), secret: env("FACEBOOK_APP_SECRET", "META_APP_SECRET"), vars: ["FACEBOOK_APP_ID", "FACEBOOK_APP_SECRET"], label: p === "facebook" ? "Facebook" : "Instagram", setup: "https://developers.facebook.com/apps (Business app with Facebook Login; one app covers Facebook and Instagram)" };
    case "tiktok":
      return { id: env("TIKTOK_CLIENT_KEY"), secret: env("TIKTOK_CLIENT_SECRET"), vars: ["TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET"], label: "TikTok", setup: "https://developers.tiktok.com/apps (add Login Kit + Content Posting API)" };
    case "linkedin":
      return { id: env("LINKEDIN_CLIENT_ID"), secret: env("LINKEDIN_CLIENT_SECRET"), vars: ["LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET"], label: "LinkedIn", setup: "https://www.linkedin.com/developers/apps (products: Sign In with LinkedIn using OpenID Connect + Share on LinkedIn / Videos)" };
  }
}

export const isConfigured = (p: Platform) => {
  const c = config(p);
  return !!c.id && !!c.secret;
};

export function baseUrl(req?: Request): string {
  const fixed = process.env.PUBLIC_BASE_URL?.trim();
  if (fixed) return fixed.replace(/\/+$/, "");
  if (req) {
    const h = req.headers;
    const host = h.get("x-forwarded-host") || h.get("host");
    const proto = h.get("x-forwarded-proto") || (host?.startsWith("localhost") || host?.startsWith("127.") ? "http" : "https");
    if (host) return `${proto}://${host}`;
    return new URL(req.url).origin;
  }
  return "http://localhost:3000";
}

export const redirectUri = (p: Platform, req?: Request) => `${baseUrl(req)}/api/oauth/${p}/callback`;

/** Is the base URL reachable from the public internet? (Instagram fetches the video from us.) */
export function publiclyReachable(req?: Request): boolean {
  try {
    const u = new URL(baseUrl(req));
    return u.protocol === "https:" && !/^(localhost|127\.|10\.|192\.168\.|0\.0\.0\.0)/.test(u.hostname);
  } catch {
    return false;
  }
}

export function providerStatus(req?: Request) {
  return PLATFORM_IDS.map((p) => {
    const c = config(p);
    return { platform: p, configured: !!c.id && !!c.secret, envVars: c.vars, redirectUri: redirectUri(p, req), setupUrl: c.setup };
  });
}

const b64u = (b: Buffer) => b.toString("base64url");
export const newVerifier = () => b64u(randomBytes(48));
const challengeS256 = (v: string) => b64u(createHash("sha256").update(v).digest());
const challengeHex = (v: string) => createHash("sha256").update(v).digest("hex"); // TikTok wants hex, not base64url

export type AuthStart = { url: string; state: string; verifier?: string };

export function authorizeUrl(p: Platform, req?: Request): AuthStart {
  const c = config(p);
  const state = b64u(randomBytes(24));
  const ru = redirectUri(p, req);
  const q = (o: Record<string, string>) => new URLSearchParams(o).toString();
  switch (p) {
    case "youtube":
      return { state, url: `https://accounts.google.com/o/oauth2/v2/auth?${q({ client_id: c.id, redirect_uri: ru, response_type: "code", scope: "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly", access_type: "offline", prompt: "consent", include_granted_scopes: "true", state })}` };
    case "x": {
      const verifier = newVerifier();
      return { state, verifier, url: `https://x.com/i/oauth2/authorize?${q({ response_type: "code", client_id: c.id, redirect_uri: ru, scope: "tweet.read tweet.write users.read media.write offline.access", state, code_challenge: challengeS256(verifier), code_challenge_method: "S256" })}` };
    }
    case "tiktok": {
      const verifier = newVerifier();
      return { state, verifier, url: `https://www.tiktok.com/v2/auth/authorize/?${q({ client_key: c.id, response_type: "code", scope: "user.info.basic,video.publish", redirect_uri: ru, state, code_challenge: challengeHex(verifier), code_challenge_method: "S256" })}` };
    }
    case "linkedin":
      return { state, url: `https://www.linkedin.com/oauth/v2/authorization?${q({ response_type: "code", client_id: c.id, redirect_uri: ru, state, scope: "openid profile w_member_social" })}` };
    case "facebook":
    case "instagram": {
      const scope = p === "facebook"
        ? "public_profile,pages_show_list,pages_read_engagement,pages_manage_posts,publish_video"
        : "public_profile,pages_show_list,pages_read_engagement,instagram_basic,instagram_content_publish";
      return { state, url: `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${q({ client_id: c.id, redirect_uri: ru, state, scope, response_type: "code" })}` };
    }
  }
}

/* ------------------------------------------------------------------ HTTP helpers ------------------------------------------------------------------ */

const SECRETISH = /(access_token|refresh_token|client_secret|code_verifier|Bearer\s+)[=":\s]+[\w\-.~+/]{8,}/gi;
const redact = (s: string) => s.replace(SECRETISH, "$1=[redacted]").slice(0, 600);

export async function http(url: string, init: RequestInit & { label: string; timeoutMs?: number } = { label: "request" }) {
  const { label, timeoutMs = 60_000, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(url, { ...rest, signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    throw new Error(`${label}: couldn't reach the server (${e instanceof Error ? e.message : e})`);
  }
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!res.ok) {
    const msg = json?.error?.message || json?.error_description || json?.message || json?.detail || json?.data?.error?.message || json?.errors?.[0]?.message || (typeof json?.error === "string" ? json.error : "") || text;
    throw new Error(`${label} failed (${res.status}): ${redact(String(msg))}`);
  }
  return { res, json, text };
}

const form = (o: Record<string, string>) => new URLSearchParams(o);

type Tok = { accessToken: string; refreshToken: string; expiresAt: Date | null; scopes: string };
const tok = (j: any, prev = ""): Tok => ({
  accessToken: j.access_token,
  refreshToken: j.refresh_token ?? prev,
  expiresAt: j.expires_in ? new Date(Date.now() + Number(j.expires_in) * 1000) : null,
  scopes: String(j.scope ?? "").replace(/,/g, " "),
});

const basic = (id: string, secret: string) => "Basic " + Buffer.from(`${id}:${secret}`).toString("base64");

/* ------------------------------------------------------------------ code → account(s) ------------------------------------------------------------------ */

export async function completeOAuth(p: Platform, code: string, verifier: string | undefined, req?: Request): Promise<AccountDraft[]> {
  const c = config(p);
  const ru = redirectUri(p, req);
  const empty = { platform: p, avatar: "", meta: {} as Record<string, string> };

  if (p === "youtube") {
    const { json } = await http("https://oauth2.googleapis.com/token", { label: "Google sign-in", method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form({ code, client_id: c.id, client_secret: c.secret, redirect_uri: ru, grant_type: "authorization_code" }) });
    const t = tok(json);
    if (!t.refreshToken) throw new Error("Google didn't return a refresh token. Remove this app at myaccount.google.com/permissions and connect again.");
    const ch = await http("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", { label: "YouTube channel lookup", headers: { Authorization: `Bearer ${t.accessToken}` } });
    const item = ch.json?.items?.[0];
    if (!item) throw new Error("That Google account has no YouTube channel. Create one at youtube.com, then connect again.");
    return [{ ...empty, ...t, externalId: item.id, handle: item.snippet?.customUrl || item.snippet?.title, displayName: item.snippet?.title ?? "", avatar: item.snippet?.thumbnails?.default?.url ?? "" }];
  }

  if (p === "x") {
    const headers: Record<string, string> = { "Content-Type": "application/x-www-form-urlencoded" };
    const body: Record<string, string> = { code, grant_type: "authorization_code", redirect_uri: ru, code_verifier: verifier ?? "", client_id: c.id };
    if (c.secret) headers.Authorization = basic(c.id, c.secret);
    const { json } = await http("https://api.x.com/2/oauth2/token", { label: "X sign-in", method: "POST", headers, body: new URLSearchParams(body) });
    const t = tok(json);
    const me = await http("https://api.x.com/2/users/me?user.fields=profile_image_url,name,username", { label: "X profile lookup", headers: { Authorization: `Bearer ${t.accessToken}` } });
    const u = me.json?.data;
    return [{ ...empty, ...t, externalId: u.id, handle: `@${u.username}`, displayName: u.name ?? u.username, avatar: u.profile_image_url ?? "", meta: { username: u.username } }];
  }

  if (p === "tiktok") {
    const { json } = await http("https://open.tiktokapis.com/v2/oauth/token/", { label: "TikTok sign-in", method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_key: c.id, client_secret: c.secret, code, grant_type: "authorization_code", redirect_uri: ru, code_verifier: verifier ?? "" }) });
    if (json.error) throw new Error(`TikTok sign-in failed: ${redact(json.error_description || json.error)}`);
    const t = tok(json);
    const me = await http("https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url", { label: "TikTok profile lookup", headers: { Authorization: `Bearer ${t.accessToken}` } });
    const u = me.json?.data?.user ?? {};
    return [{ ...empty, ...t, externalId: json.open_id || u.open_id, handle: u.display_name || "TikTok account", displayName: u.display_name ?? "", avatar: u.avatar_url ?? "" }];
  }

  if (p === "linkedin") {
    const { json } = await http("https://www.linkedin.com/oauth/v2/accessToken", { label: "LinkedIn sign-in", method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: c.id, client_secret: c.secret, redirect_uri: ru }) });
    const t = tok(json);
    const me = await http("https://api.linkedin.com/v2/userinfo", { label: "LinkedIn profile lookup", headers: { Authorization: `Bearer ${t.accessToken}` } });
    const u = me.json;
    return [{ ...empty, ...t, externalId: u.sub, handle: u.name || "LinkedIn member", displayName: u.name ?? "", avatar: u.picture ?? "" }];
  }

  // facebook + instagram: one Facebook login → every Page the person manages (and the Instagram account linked to it)
  const g = `https://graph.facebook.com/${GRAPH_VERSION}`;
  const short = await http(`${g}/oauth/access_token?${new URLSearchParams({ client_id: c.id, client_secret: c.secret, redirect_uri: ru, code })}`, { label: "Facebook sign-in" });
  const long = await http(`${g}/oauth/access_token?${new URLSearchParams({ grant_type: "fb_exchange_token", client_id: c.id, client_secret: c.secret, fb_exchange_token: short.json.access_token })}`, { label: "Facebook token exchange" });
  const user = long.json.access_token as string;
  const pages = await http(`${g}/me/accounts?${new URLSearchParams({ fields: "id,name,access_token,picture{url},instagram_business_account{id,username,profile_picture_url}", limit: "50", access_token: user })}`, { label: "Facebook Pages lookup" });
  const out: AccountDraft[] = [];
  for (const pg of pages.json?.data ?? []) {
    if (p === "facebook") {
      out.push({ ...empty, accessToken: pg.access_token, refreshToken: "", expiresAt: null, scopes: "pages_manage_posts publish_video", externalId: pg.id, handle: pg.name, displayName: pg.name, avatar: pg.picture?.data?.url ?? "", meta: { pageId: pg.id } });
    } else if (pg.instagram_business_account) {
      const ig = pg.instagram_business_account;
      out.push({ ...empty, accessToken: pg.access_token, refreshToken: "", expiresAt: null, scopes: "instagram_content_publish", externalId: ig.id, handle: `@${ig.username}`, displayName: ig.username, avatar: ig.profile_picture_url ?? "", meta: { pageId: pg.id, igId: ig.id } });
    }
  }
  if (!out.length) {
    throw new Error(p === "facebook"
      ? "No Facebook Pages found. Videos can only be posted to Pages you manage, and you must tick them on the permission screen."
      : "No Instagram professional account found. It must be a Business or Creator account linked to a Facebook Page you manage, and the Page must be ticked on the permission screen.");
  }
  return out;
}

/* ------------------------------------------------------------------ refresh ------------------------------------------------------------------ */

/** Returns fresh credentials, or null when this platform's tokens don't expire / can't be refreshed. */
export async function refreshToken(p: Platform, refresh: string): Promise<Tok | null> {
  const c = config(p);
  if (!refresh) return null;
  if (p === "youtube") {
    const { json } = await http("https://oauth2.googleapis.com/token", { label: "Google token refresh", method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: c.id, client_secret: c.secret, refresh_token: refresh, grant_type: "refresh_token" }) });
    return tok(json, refresh);
  }
  if (p === "x") {
    const headers: Record<string, string> = { "Content-Type": "application/x-www-form-urlencoded" };
    if (c.secret) headers.Authorization = basic(c.id, c.secret);
    const { json } = await http("https://api.x.com/2/oauth2/token", { label: "X token refresh", method: "POST", headers, body: new URLSearchParams({ refresh_token: refresh, grant_type: "refresh_token", client_id: c.id }) });
    return tok(json, refresh);
  }
  if (p === "tiktok") {
    const { json } = await http("https://open.tiktokapis.com/v2/oauth/token/", { label: "TikTok token refresh", method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_key: c.id, client_secret: c.secret, grant_type: "refresh_token", refresh_token: refresh }) });
    if (json.error) throw new Error(`TikTok token refresh failed: ${redact(json.error_description || json.error)}`);
    return tok(json, refresh);
  }
  if (p === "linkedin") {
    const { json } = await http("https://www.linkedin.com/oauth/v2/accessToken", { label: "LinkedIn token refresh", method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh, client_id: c.id, client_secret: c.secret }) });
    return tok(json, refresh);
  }
  return null;
}
