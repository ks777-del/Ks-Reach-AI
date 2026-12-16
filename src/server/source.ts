import { YoutubeTranscript } from "youtube-transcript";
import type { TranscriptSeg } from "@/db/schema";
import { assertPublicUrl, safeText } from "./netguard";

export type Platform = "youtube" | "instagram" | "x" | "facebook" | "tiktok" | "file" | "link";

export type ResolvedSource = {
  platform: Platform;
  kind: "youtube" | "file" | "embed";
  videoRef: string;
  title: string;
  author: string;
  thumbnail: string;
  durationSec: number;
  transcript: TranscriptSeg[];
  transcriptSource: "captions" | "whisper" | "post-text" | "estimated";
};

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

export function detectPlatform(raw: string): Platform {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return "link";
  }
  const h = u.hostname.replace(/^www\.|^m\./, "");
  if (u.pathname.startsWith("/api/media/")) return "file";
  if (/\.(mp4|webm|mov|m4v)$/i.test(u.pathname)) return "file";
  if (h === "youtu.be" || h.endsWith("youtube.com")) return "youtube";
  if (h.endsWith("instagram.com")) return "instagram";
  if (h === "x.com" || h.endsWith("twitter.com")) return "x";
  if (h.endsWith("facebook.com") || h === "fb.watch" || h.endsWith("fb.com")) return "facebook";
  if (h.endsWith("tiktok.com")) return "tiktok";
  return "link";
}

export function youtubeId(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (u.hostname.includes("youtu.be")) return u.pathname.slice(1).split("/")[0] || null;
    if (u.searchParams.get("v")) return u.searchParams.get("v");
    const m = u.pathname.match(/\/(shorts|embed|live|v)\/([\w-]{6,})/);
    return m ? m[2] : null;
  } catch {
    return null;
  }
}

async function getJson<T>(url: string, ms = 8000): Promise<T | null> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { "user-agent": UA } });
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}

async function getOg(url: string): Promise<{ title: string; description: string; image: string }> {
  try {
    // user-supplied URL: only ever fetched through the SSRF guard
    const r = await safeText(url, { timeoutMs: 8000, maxBytes: 1_500_000, headers: { "user-agent": "facebookexternalhit/1.1", "accept-language": "en" } });
    const html = r.text;
    const pick = (p: string) => {
      const m =
        html.match(new RegExp(`<meta[^>]+property=["']${p}["'][^>]+content=["']([^"']*)["']`, "i")) ||
        html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+property=["']${p}["']`, "i"));
      return m ? decode(m[1]) : "";
    };
    return { title: pick("og:title"), description: pick("og:description"), image: pick("og:image") };
  } catch {
    return { title: "", description: "", image: "" };
  }
}

function decode(s: string) {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&mdash;/g, "—")
    .replace(/&nbsp;/g, " ")
    .replace(/&hellip;/g, "…")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\\n/g, "\n");
}

/** Spread post text across an estimated duration (reading speed) */
export function textToTranscript(text: string): { segs: TranscriptSeg[]; duration: number } {
  const clean = text.replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim();
  const sentences = clean.match(/[^.!?\n]+[.!?]*/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
  const segs: TranscriptSeg[] = [];
  let t = 0.5;
  for (const s of sentences) {
    const words = s.split(/\s+/).length;
    const d = Math.max(1.4, words / 2.7);
    segs.push({ s: t, e: t + d, text: s });
    t += d + 0.15;
  }
  return { segs, duration: Math.max(12, Math.ceil(t + 1)) };
}

function normalizeTranscript(items: { text: string; duration: number; offset: number }[]): TranscriptSeg[] {
  if (!items.length) return [];
  const durs = items.map((i) => i.duration).sort((a, b) => a - b);
  const med = durs[Math.floor(durs.length / 2)];
  const k = med > 100 ? 1000 : 1; // ms vs seconds
  return items
    .map((i) => ({
      s: i.offset / k,
      e: (i.offset + i.duration) / k,
      text: decode(i.text).replace(/\s+/g, " ").trim(),
    }))
    .filter((s) => s.text && !/^\[.*\]$/.test(s.text));
}

async function fetchYoutubeTranscript(id: string): Promise<TranscriptSeg[]> {
  for (const cfg of [{ lang: "en" }, undefined]) {
    try {
      const items = await YoutubeTranscript.fetchTranscript(id, cfg);
      const segs = normalizeTranscript(items);
      if (segs.length > 3) return segs;
    } catch {
      /* try next */
    }
  }
  return [];
}

async function youtubeLength(id: string): Promise<number> {
  try {
    const r = await fetch(`https://www.youtube.com/watch?v=${id}`, {
      signal: AbortSignal.timeout(8000),
      headers: { "user-agent": UA, "accept-language": "en" },
    });
    const m = (await r.text()).match(/"lengthSeconds":"(\d+)"/);
    return m ? Number(m[1]) : 0;
  } catch {
    return 0;
  }
}

export async function resolveSource(url: string, opts?: { fileName?: string }): Promise<ResolvedSource> {
  const platform = detectPlatform(url);
  // uploads live on this server; everything else must point at the public internet
  if (!new URL(url).pathname.startsWith("/api/media/")) await assertPublicUrl(url);

  if (platform === "youtube") {
    const id = youtubeId(url);
    if (!id) throw new Error("Couldn't find a video id in that YouTube link.");
    const [meta, transcript, len] = await Promise.all([
      getJson<{ title: string; author_name: string }>(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}&format=json`,
      ),
      fetchYoutubeTranscript(id),
      youtubeLength(id),
    ]);
    if (!meta && !transcript.length && !len) {
      throw new Error("That YouTube video isn't reachable (private, removed or region blocked).");
    }
    const tEnd = transcript.length ? transcript[transcript.length - 1].e : 0;
    const duration = len || Math.ceil(tEnd + 2) || 480;
    const title = meta?.title ?? "YouTube video";
    return {
      platform,
      kind: "youtube",
      videoRef: id,
      title,
      author: meta?.author_name ?? "",
      thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      durationSec: duration,
      transcript: transcript.length ? transcript : [],
      transcriptSource: transcript.length ? "captions" : "estimated",
    };
  }

  if (platform === "file") {
    return {
      platform,
      kind: "file",
      videoRef: url,
      title: opts?.fileName?.replace(/\.[a-z0-9]+$/i, "") || "Uploaded video",
      author: "Direct upload",
      thumbnail: "",
      durationSec: 0, // filled by player/probe client side; estimated by pipeline
      transcript: [],
      transcriptSource: "estimated",
    };
  }

  if (platform === "x") {
    const clean = url.replace("twitter.com", "x.com");
    const meta = await getJson<{ html: string; author_name: string }>(
      `https://publish.twitter.com/oembed?omit_script=1&url=${encodeURIComponent(clean)}`,
    );
    const text = meta
      ? decode(meta.html.replace(/<br\s*\/?>/g, "\n").replace(/<\/p>/g, "\n").replace(/<[^>]+>/g, "")).split(/\n\s*—/)[0].trim()
      : "";
    const idm = clean.match(/status\/(\d+)/);
    const { segs, duration } = textToTranscript(text);
    return {
      platform,
      kind: "embed",
      videoRef: idm ? `https://platform.twitter.com/embed/Tweet.html?id=${idm[1]}&theme=light` : "",
      title: text.slice(0, 90) || "X post",
      author: meta?.author_name ?? "",
      thumbnail: "",
      durationSec: duration,
      transcript: segs,
      transcriptSource: segs.length ? "post-text" : "estimated",
    };
  }

  if (platform === "instagram" || platform === "facebook" || platform === "tiktok") {
    const og = await getOg(url);
    const clean = url.split("?")[0].replace(/\/?$/, "/");
    const text = og.description || og.title;
    const { segs, duration } = textToTranscript(text.replace(/^[\d.,KM]+ likes.*?: "/i, "").replace(/"$/, ""));
    const embed =
      platform === "instagram"
        ? `${clean}embed/`
        : platform === "facebook"
          ? `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}&show_text=false`
          : "";
    return {
      platform,
      kind: "embed",
      videoRef: embed,
      title: (og.title || `${platform[0].toUpperCase() + platform.slice(1)} reel`).slice(0, 100),
      author: "",
      thumbnail: og.image,
      durationSec: duration,
      transcript: segs,
      transcriptSource: segs.length ? "post-text" : "estimated",
    };
  }

  // generic link
  const og = await getOg(url);
  const { segs, duration } = textToTranscript(og.description);
  return {
    platform: "link",
    kind: "embed",
    videoRef: "",
    title: og.title || new URL(url).hostname,
    author: "",
    thumbnail: og.image,
    durationSec: duration,
    transcript: segs,
    transcriptSource: segs.length ? "post-text" : "estimated",
  };
}
