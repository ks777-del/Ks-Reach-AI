import { and, eq, sql } from "drizzle-orm";
import { openAsBlob } from "node:fs";
import { stat } from "node:fs/promises";
import { db } from "@/db";
import { clips, renders, scheduledPosts, socialAccounts } from "@/db/schema";
import { enqueue } from "../jobs";
import { processRender, renderFile, specOf, stable } from "../render/job";
import { decrypt, encrypt, sign } from "./crypto";
import { GRAPH_VERSION, LINKEDIN_VERSION, baseUrl, http, publiclyReachable, refreshToken, type Platform } from "./providers";

type Account = typeof socialAccounts.$inferSelect;
type Ctx = { token: string; account: Account; file: string; size: number; title: string; text: string; renderId: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

/** Short link-safe expiring URL that lets Instagram fetch a render without a login. */
export function signedRenderUrl(renderId: string, ttlSec = 3600): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  return `${baseUrl()}/api/public/renders/${renderId}?exp=${exp}&sig=${sign(`render:${renderId}:${exp}`)}`;
}

/* ----------------------------------------------------------------- text ----------------------------------------------------------------- */

function composeText(caption: string, tags: string[], limit: number): string {
  const missing = tags.filter((t) => t && !caption.includes(t));
  let t = [caption.trim(), missing.join(" ")].filter(Boolean).join("\n\n");
  if (t.length > limit) t = t.slice(0, limit - 1).trimEnd() + "…";
  return t;
}

/* ----------------------------------------------------------------- adapters ----------------------------------------------------------------- */

async function uploadChunks(file: string, size: number, chunk: number, send: (blob: Blob, i: number, start: number, end: number) => Promise<void>) {
  const blob = await openAsBlob(file);
  let i = 0;
  for (let start = 0; start < size; start += chunk, i++) {
    const end = Math.min(size, start + chunk);
    await send(blob.slice(start, end), i, start, end);
  }
}

async function postYouTube(c: Ctx) {
  const privacy = process.env.YOUTUBE_PRIVACY || "public"; // public | unlisted | private
  const meta = {
    snippet: { title: c.title.slice(0, 100), description: c.text.slice(0, 4900), categoryId: "22" },
    status: { privacyStatus: privacy, selfDeclaredMadeForKids: false },
  };
  const init = await http("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    label: "YouTube upload start", method: "POST",
    headers: { ...bearer(c.token), "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": "video/mp4", "X-Upload-Content-Length": String(c.size) },
    body: JSON.stringify(meta),
  });
  const loc = init.res.headers.get("location");
  if (!loc) throw new Error("YouTube didn't return an upload address.");
  const up = await http(loc, { label: "YouTube upload", method: "PUT", timeoutMs: 30 * 60_000, headers: { "Content-Type": "video/mp4" }, body: await openAsBlob(c.file) });
  const id = up.json?.id;
  if (!id) throw new Error("YouTube accepted the upload but returned no video id.");
  return { url: `https://youtube.com/${meta.status.privacyStatus === "private" ? "watch?v=" : "shorts/"}${id}`, note: privacy !== "public" ? `Uploaded as ${privacy}` : "" };
}

async function postX(c: Ctx) {
  const api = "https://api.x.com/2/media/upload";
  const init = await http(`${api}/initialize`, { label: "X media start", method: "POST", headers: { ...bearer(c.token), "Content-Type": "application/json" }, body: JSON.stringify({ media_type: "video/mp4", total_bytes: c.size, media_category: "tweet_video" }) });
  const mediaId = String(init.json?.data?.id ?? "");
  if (!mediaId) throw new Error("X didn't return a media id.");
  await uploadChunks(c.file, c.size, 4 * 1024 * 1024, async (blob, i) => {
    const fd = new FormData();
    fd.set("segment_index", String(i));
    fd.set("media", blob, "clip.mp4");
    await http(`${api}/${mediaId}/append`, { label: `X media upload (part ${i + 1})`, method: "POST", headers: bearer(c.token), body: fd, timeoutMs: 5 * 60_000 });
  });
  let fin = await http(`${api}/${mediaId}/finalize`, { label: "X media finish", method: "POST", headers: bearer(c.token) });
  for (let n = 0; n < 60; n++) {
    const info = fin.json?.data?.processing_info;
    if (!info || info.state === "succeeded") break;
    if (info.state === "failed") throw new Error(`X couldn't process the video: ${info.error?.message ?? "unknown reason"}`);
    await sleep(Math.max(2, info.check_after_secs ?? 3) * 1000);
    fin = await http(`${api}?command=STATUS&media_id=${mediaId}`, { label: "X media status", headers: bearer(c.token) });
  }
  const tw = await http("https://api.x.com/2/tweets", { label: "X post", method: "POST", headers: { ...bearer(c.token), "Content-Type": "application/json" }, body: JSON.stringify({ text: c.text, media: { media_ids: [mediaId] } }) });
  const id = tw.json?.data?.id;
  return { url: `https://x.com/${c.account.meta.username || c.account.handle.replace(/^@/, "")}/status/${id}`, note: "" };
}

async function postTikTok(c: Ctx) {
  const h = { ...bearer(c.token), "Content-Type": "application/json; charset=UTF-8" };
  const ci = await http("https://open.tiktokapis.com/v2/post/publish/creator_info/query/", { label: "TikTok creator info", method: "POST", headers: h });
  const options: string[] = ci.json?.data?.privacy_level_options ?? [];
  const wanted = process.env.TIKTOK_PRIVACY || "PUBLIC_TO_EVERYONE";
  // apps that haven't passed TikTok's audit may only post privately; use what the account allows
  const privacy = options.includes(wanted) ? wanted : options[0] ?? "SELF_ONLY";
  const chunk = c.size <= 64 * 1024 * 1024 ? c.size : 32 * 1024 * 1024;
  const count = Math.max(1, Math.floor(c.size / chunk));
  const init = await http("https://open.tiktokapis.com/v2/post/publish/video/init/", {
    label: "TikTok upload start", method: "POST", headers: h,
    body: JSON.stringify({
      post_info: { title: c.text.slice(0, 2200), privacy_level: privacy, disable_duet: false, disable_comment: false, disable_stitch: false },
      source_info: { source: "FILE_UPLOAD", video_size: c.size, chunk_size: chunk, total_chunk_count: count },
    }),
  });
  if (init.json?.error?.code && init.json.error.code !== "ok") throw new Error(`TikTok refused the post: ${init.json.error.message}`);
  const { publish_id: pid, upload_url: uploadUrl } = init.json?.data ?? {};
  if (!pid || !uploadUrl) throw new Error("TikTok didn't return an upload address.");
  // the last chunk absorbs the remainder
  const blob = await openAsBlob(c.file);
  for (let i = 0; i < count; i++) {
    const start = i * chunk;
    const end = i === count - 1 ? c.size : start + chunk;
    await http(uploadUrl, { label: `TikTok upload (part ${i + 1}/${count})`, method: "PUT", timeoutMs: 10 * 60_000, headers: { "Content-Type": "video/mp4", "Content-Range": `bytes ${start}-${end - 1}/${c.size}` }, body: blob.slice(start, end) });
  }
  for (let n = 0; n < 60; n++) {
    await sleep(5000);
    const st = await http("https://open.tiktokapis.com/v2/post/publish/status/fetch/", { label: "TikTok status", method: "POST", headers: h, body: JSON.stringify({ publish_id: pid }) });
    const s = st.json?.data?.status;
    if (s === "PUBLISH_COMPLETE") {
      const postId = st.json?.data?.publicaly_available_post_id?.[0];
      return { url: postId ? `https://www.tiktok.com/@/video/${postId}` : "https://www.tiktok.com/", note: privacy === "SELF_ONLY" ? "Posted privately: TikTok only allows public posts from apps that passed their audit" : "" };
    }
    if (s === "FAILED") throw new Error(`TikTok rejected the video: ${st.json?.data?.fail_reason ?? "unknown reason"}`);
  }
  throw new Error("TikTok is still processing the video. Check the TikTok app shortly.");
}

async function postLinkedIn(c: Ctx) {
  const headers = { ...bearer(c.token), "LinkedIn-Version": LINKEDIN_VERSION, "X-Restli-Protocol-Version": "2.0.0", "Content-Type": "application/json" };
  const owner = `urn:li:person:${c.account.externalId}`;
  const init = await http("https://api.linkedin.com/rest/videos?action=initializeUpload", { label: "LinkedIn upload start", method: "POST", headers, body: JSON.stringify({ initializeUploadRequest: { owner, fileSizeBytes: c.size, uploadCaptions: false, uploadThumbnail: false } }) });
  const v = init.json?.value;
  if (!v?.video || !v.uploadInstructions?.length) throw new Error("LinkedIn didn't return upload instructions.");
  const blob = await openAsBlob(c.file);
  const etags: string[] = [];
  for (const [i, ins] of (v.uploadInstructions as { firstByte: number; lastByte: number; uploadUrl: string }[]).entries()) {
    const r = await http(ins.uploadUrl, { label: `LinkedIn upload (part ${i + 1})`, method: "PUT", timeoutMs: 10 * 60_000, headers: { "Content-Type": "application/octet-stream" }, body: blob.slice(ins.firstByte, ins.lastByte + 1) });
    const et = r.res.headers.get("etag");
    if (!et) throw new Error("LinkedIn didn't confirm an uploaded part.");
    etags.push(et.replace(/"/g, ""));
  }
  await http("https://api.linkedin.com/rest/videos?action=finalizeUpload", { label: "LinkedIn upload finish", method: "POST", headers, body: JSON.stringify({ finalizeUploadRequest: { video: v.video, uploadToken: v.uploadToken ?? "", uploadedPartIds: etags } }) });
  for (let n = 0; n < 60; n++) {
    const st = await http(`https://api.linkedin.com/rest/videos/${encodeURIComponent(v.video)}`, { label: "LinkedIn video status", headers });
    if (st.json?.status === "AVAILABLE") break;
    if (st.json?.status === "PROCESSING_FAILED") throw new Error("LinkedIn couldn't process the video.");
    await sleep(4000);
  }
  const post = await http("https://api.linkedin.com/rest/posts", {
    label: "LinkedIn post", method: "POST", headers,
    body: JSON.stringify({ author: owner, commentary: c.text, visibility: "PUBLIC", distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] }, content: { media: { title: c.title.slice(0, 200), id: v.video } }, lifecycleState: "PUBLISHED", isReshareDisabledByAuthor: false }),
  });
  const urn = post.res.headers.get("x-restli-id") || post.res.headers.get("x-linkedin-id") || "";
  return { url: urn ? `https://www.linkedin.com/feed/update/${urn}` : "https://www.linkedin.com/feed/", note: "" };
}

async function postFacebook(c: Ctx) {
  const pageId = c.account.meta.pageId || c.account.externalId;
  const fd = new FormData();
  fd.set("access_token", c.token);
  fd.set("title", c.title.slice(0, 250));
  fd.set("description", c.text);
  fd.set("source", await openAsBlob(c.file), "clip.mp4");
  const r = await http(`https://graph-video.facebook.com/${GRAPH_VERSION}/${pageId}/videos`, { label: "Facebook upload", method: "POST", body: fd, timeoutMs: 30 * 60_000 });
  const id = r.json?.id;
  if (!id) throw new Error("Facebook accepted the upload but returned no video id.");
  return { url: `https://www.facebook.com/watch/?v=${id}`, note: "" };
}

async function postInstagram(c: Ctx) {
  if (!publiclyReachable()) {
    throw new Error("Instagram downloads the video from this server, so PUBLIC_BASE_URL must be a public https address (not localhost). Set it and redeploy.");
  }
  const igId = c.account.meta.igId || c.account.externalId;
  const g = `https://graph.facebook.com/${GRAPH_VERSION}`;
  const made = await http(`${g}/${igId}/media`, { label: "Instagram container", method: "POST", body: new URLSearchParams({ media_type: "REELS", video_url: signedRenderUrl(c.renderId), caption: c.text, share_to_feed: "true", access_token: c.token }) });
  const container = made.json?.id;
  if (!container) throw new Error("Instagram didn't return a container id.");
  for (let n = 0; n < 90; n++) {
    await sleep(4000);
    const st = await http(`${g}/${container}?fields=status_code,status&access_token=${encodeURIComponent(c.token)}`, { label: "Instagram processing status" });
    if (st.json?.status_code === "FINISHED") break;
    if (st.json?.status_code === "ERROR" || st.json?.status_code === "EXPIRED") throw new Error(`Instagram couldn't process the video: ${st.json?.status ?? st.json.status_code}`);
    if (n === 89) throw new Error("Instagram is taking too long to process the video.");
  }
  const pub = await http(`${g}/${igId}/media_publish`, { label: "Instagram publish", method: "POST", body: new URLSearchParams({ creation_id: container, access_token: c.token }) });
  const mediaId = pub.json?.id;
  let url = "https://www.instagram.com/";
  try {
    const pl = await http(`${g}/${mediaId}?fields=permalink&access_token=${encodeURIComponent(c.token)}`, { label: "Instagram link" });
    if (pl.json?.permalink) url = pl.json.permalink;
  } catch { /* link is cosmetic */ }
  return { url, note: "" };
}

const LIMIT: Record<Platform, number> = { youtube: 4900, instagram: 2200, x: 280, facebook: 5000, tiktok: 2200, linkedin: 3000 };
const ADAPTERS: Record<Platform, (c: Ctx) => Promise<{ url: string; note: string }>> = {
  youtube: postYouTube, x: postX, tiktok: postTikTok, linkedin: postLinkedIn, facebook: postFacebook, instagram: postInstagram,
};

/* ----------------------------------------------------------------- orchestration ----------------------------------------------------------------- */

/** A usable access token, refreshing it first when it is about to expire. Marks the account `expired` if it can't. */
export async function accessTokenFor(a: Account): Promise<string> {
  if (a.status === "disconnected") throw new Error("This account is disconnected. Connect it again from Accounts.");
  if (!a.accessToken) throw new Error("This account has no live connection. Connect it again from Accounts.");
  const soon = a.expiresAt && a.expiresAt.getTime() < Date.now() + 2 * 60_000;
  if (!soon) return decrypt(a.accessToken);
  try {
    const t = await refreshToken(a.platform as Platform, a.refreshToken ? decrypt(a.refreshToken) : "");
    if (!t) throw new Error("expired");
    await db.update(socialAccounts).set({ accessToken: encrypt(t.accessToken), refreshToken: encrypt(t.refreshToken), expiresAt: t.expiresAt, status: "connected" }).where(eq(socialAccounts.id, a.id));
    return t.accessToken;
  } catch (e) {
    await db.update(socialAccounts).set({ status: "expired" }).where(eq(socialAccounts.id, a.id));
    throw new Error(`The ${a.platform} login expired${e instanceof Error && e.message !== "expired" ? ` (${e.message})` : ""}. Reconnect the account in Accounts.`);
  }
}

/** The finished MP4 for a clip's *current* edit: reuse a matching render, otherwise render now. */
async function ensureRender(clipId: string): Promise<{ id: string; file: string }> {
  const [clip] = await db.select().from(clips).where(eq(clips.id, clipId));
  if (!clip) throw new Error("The clip was deleted.");
  const want = stable(specOf(clip));
  const done = await db.select().from(renders).where(and(eq(renders.clipId, clipId), eq(renders.status, "done"))).orderBy(sql`${renders.createdAt} desc`).limit(5);
  for (const r of done) {
    if (stable(r.spec) === want && (await stat(renderFile(r.id)).then((s) => s.size > 0, () => false))) return { id: r.id, file: renderFile(r.id) };
  }
  const [row] = await db.insert(renders).values({ clipId, spec: specOf(clip) }).returning();
  await processRender(row.id);
  const [after] = await db.select().from(renders).where(eq(renders.id, row.id));
  if (after?.status !== "done") throw new Error(`Rendering the video failed: ${after?.error || "unknown error"}`);
  return { id: row.id, file: renderFile(row.id) };
}

async function stage(id: string, s: string) {
  await db.update(scheduledPosts).set({ stage: s }).where(eq(scheduledPosts.id, id));
}

/** Worker-side: render (if needed), upload to the platform, record the result. Never retried automatically (a retry could double-post). */
export async function publishPost(postId: string) {
  const [row] = await db
    .select({ post: scheduledPosts, account: socialAccounts, clip: clips })
    .from(scheduledPosts)
    .innerJoin(socialAccounts, eq(scheduledPosts.accountId, socialAccounts.id))
    .innerJoin(clips, eq(scheduledPosts.clipId, clips.id))
    .where(eq(scheduledPosts.id, postId));
  if (!row || row.post.status === "published" || row.post.status === "cancelled") return;
  const platform = row.account.platform as Platform;
  try {
    await db.update(scheduledPosts).set({ status: "publishing", error: "" }).where(eq(scheduledPosts.id, postId));
    await stage(postId, "Preparing video");
    const render = await ensureRender(row.clip.id);
    const size = (await stat(render.file)).size;
    await stage(postId, "Connecting");
    const token = await accessTokenFor(row.account);
    await stage(postId, "Uploading");
    const text = composeText(row.post.caption, row.post.hashtags, LIMIT[platform] ?? 2200);
    const out = await ADAPTERS[platform]({ token, account: row.account, file: render.file, size, title: row.clip.title, text, renderId: render.id });
    await db.update(scheduledPosts).set({ status: "published", stage: out.note, publishedAt: new Date(), externalUrl: out.url, error: "" }).where(eq(scheduledPosts.id, postId));
  } catch (e) {
    await db.update(scheduledPosts).set({ status: "failed", stage: "", error: (e instanceof Error ? e.message : "Publish failed").slice(0, 600) }).where(eq(scheduledPosts.id, postId));
  }
}

/** Atomically claim due posts (safe with several workers) and hand each to the queue. */
export async function runDuePosts() {
  const claimed = await db
    .update(scheduledPosts)
    .set({ status: "publishing", stage: "Queued" })
    .where(sql`${scheduledPosts.id} in (select id from ${scheduledPosts} where ${scheduledPosts.status} = 'scheduled' and ${scheduledPosts.scheduledAt} <= now() order by ${scheduledPosts.scheduledAt} for update skip locked limit 20)`)
    .returning({ id: scheduledPosts.id });
  for (const c of claimed) {
    try {
      await enqueue("post", { postId: c.id }, { key: c.id });
    } catch {
      await db.update(scheduledPosts).set({ status: "scheduled", stage: "" }).where(eq(scheduledPosts.id, c.id)); // Redis hiccup: try again next tick
    }
  }
  return claimed.length;
}

/** Retry = put it back on the schedule for "now"; the worker's next tick picks it up. */
export async function retryPost(id: string) {
  await db.update(scheduledPosts).set({ status: "scheduled", error: "", stage: "", scheduledAt: new Date() }).where(and(eq(scheduledPosts.id, id), sql`${scheduledPosts.status} in ('failed','cancelled')`));
}


