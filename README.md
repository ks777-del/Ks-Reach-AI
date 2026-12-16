# AI Video Repurposing Platform

Paste a link or upload a video → get ranked, captioned short clips → export real MP4s.
Single-tenant by design: no accounts, no user table. Run it for yourself or your team behind your own network/auth.

## How it works

1. **Source.** YouTube captions are used when they exist. Otherwise (uploads, and links when `yt-dlp` is installed) the audio is
   extracted with ffmpeg, split into 10-minute chunks and sent to **Whisper** for a **word-level** transcript.
2. **Ranking.** An **LLM** reads the timestamped transcript and returns the best clips with a score, a title, an on-screen hook and
   hashtags. Its timestamps are snapped to real word boundaries and validated; the keyword heuristics fill any gaps and are the
   fallback when no LLM is configured.
3. **Editor.** Style captions, trim, cut words, frame (9:16 / 1:1 / 16:9), zoom/pan, hook banner, background.
4. **Export.** *Export MP4* queues a **BullMQ** job. The **worker** runs ffmpeg: crops/zooms like the editor, removes cut words,
   and burns in the animated captions, hook banner and progress bar (H.264 + AAC, 1080×1920 for 9:16).

## Setup

Requires Node 22+, Postgres, Redis and **ffmpeg built with libass** (most distro/Homebrew builds). `yt-dlp` is optional.

```bash
cp .env.example .env        # fill in the keys you want
docker compose -f docker-compose.dev.yml up -d   # Postgres + Redis only (or use your own)
npm install
npm run db:push             # creates the tables
npm run fonts               # downloads the caption fonts used for burned-in captions
npm run dev                 # web app  → http://localhost:3000
npm run worker              # render worker (separate terminal)
```

Check what this install can do at `GET /api/capabilities` (whisper, llm, ffmpeg, yt-dlp, redis, render workers).

The web app and the worker must see the same `DATA_DIR` (default `./.data`) because uploads and finished MP4s live there.
Run several workers (or raise `RENDER_CONCURRENCY`) to render in parallel. Finished MP4s are removed after `RENDER_RETENTION_HOURS`.

### Everything in Docker

```bash
cp .env.example .env        # optional keys; APP_PASSWORD is a good idea
docker compose up --build   # Postgres, Redis, one-shot schema migration, web (:3000) and worker, with ffmpeg, yt-dlp and fonts baked in
```

The web and worker containers share one `appdata` volume (`/data`). Scale renders with `docker compose up --scale worker=3`.
Behind a reverse proxy, set `PUBLIC_BASE_URL` to the public https address.

## What the app does for you

- **Queue.** Importing, re-scanning, transcription, rendering, auto-framing and scheduled posting all run on one BullMQ queue,
  so jobs survive restarts (the worker re-queues anything left half-done on boot).
- **Access.** Set `APP_PASSWORD` for a login page and/or `API_KEY` for scripts. Unset = open (fine on localhost).
- **Safety.** Pasted links are checked against private/internal address ranges (SSRF), uploads stream to disk with a size cap and a real
  video check, yt-dlp is limited to known sites, and expensive endpoints are rate limited per IP.
- **Housekeeping.** Temp files, cached downloads, orphaned uploads and old renders are cleaned up on a schedule.
- **Framing.** Clips are auto-centred on the speaker (motion analysis), `Pan` reaches both edges of any source, and *Remake as 16:9*
  creates a landscape copy (portrait sources are letterboxed over a blurred background instead of being cropped).

## Social publishing

Connect accounts on the **Accounts** page with each platform's real OAuth sign-in. You must create your own developer app per platform
(the page shows the exact env vars and the Redirect URI to register). Tokens are stored encrypted (AES-256-GCM).
The worker renders the clip (if needed), uploads it and records the post link.

| Platform | How it posts | Caveats |
|---|---|---|
| YouTube | Data API v3 resumable upload (Shorts for ≤3 min vertical) | Unverified Google apps can only publish private videos |
| X | v2 chunked media upload + `/2/tweets` | Needs an X plan with write access |
| TikTok | Content Posting API (file upload) | Unaudited apps are limited to private posts |
| LinkedIn | Videos API + Posts API (personal profile) | Needs the Share on LinkedIn product; API version via `LINKEDIN_API_VERSION` |
| Facebook | Page video upload | Meta app review for Pages you don't own |
| Instagram | Reels container → publish | Business/Creator account, Meta review, and a public https `PUBLIC_BASE_URL` (Instagram downloads the MP4 from a signed link) |

## What works without which keys

| Feature | Needs |
|---|---|
| YouTube clips with caption-based timing | nothing |
| Word-accurate transcript for uploads / other links | Whisper endpoint (+ `yt-dlp` for links) |
| AI-picked clips, titles, hooks | LLM endpoint (otherwise heuristics) |
| MP4 export | Redis + worker + ffmpeg (+ `yt-dlp` for non-upload sources) |
| Publishing to social accounts | Your own developer app per platform + worker (see above) |

## Notes

- Downloading videos with `yt-dlp` may violate a platform's terms; use it only on content you have the right to repurpose.
- Without `APP_PASSWORD`/`API_KEY` there is no authentication. Set one before exposing this beyond your own machine, and put it behind HTTPS.
- Tests: `npm test` (clip scoring, captions, render filters + a real ffmpeg render, SSRF guard, crypto). `npm run typecheck`.
- Caption look in the MP4 is a close approximation of the editor preview (libass vs. browser CSS): the "pill" highlight is
  drawn as a rounded outline, and glow/soft shadows are blurred duplicates.
