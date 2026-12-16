# Architecture

This document describes the whole architecture of **KS REACH AI - AI Video Repurposing Platform**: what runs where, how a video becomes ranked captioned clips and MP4 exports, how data is stored, and how the pieces are secured and deployed.

---

## 1. Purpose and scope

The platform is a **single-tenant** web application for repurposing long-form video into short clips:

1. **Ingest** - paste a video link (YouTube, Instagram, TikTok, X, Facebook, direct video URLs, other sites via yt-dlp) or upload a local video file.
2. **Transcribe** - use the platform's caption track when available (YouTube), otherwise speech-to-text through a Whisper-compatible API (uploads and downloaded links).
3. **Pick moments** - an LLM ranks and titles clips from the timestamped transcript; keyword/emotion heuristics fill gaps and act as the fallback when no LLM is configured.
4. **Edit & style** - each clip is a set of timed words plus caption styling and framing settings (9:16, 1:1, 16:9), edited in a browser editor with live preview.
5. **Export** - the worker renders a real MP4 with FFmpeg: cut, zoom/pan, word cuts, animated burned-in captions (libass), hook banner, progress bar.
6. **Publish** - clips can be scheduled and published through each platform's real OAuth API; tokens are stored encrypted.

There are no user accounts or per-user data isolation ("single-tenant by design"). Access control is an optional shared password / API key gate, meant to sit behind the operator's own network or reverse proxy.

---

## 2. Technology stack

| Layer | Technology |
|---|---|
| Web framework | Next.js **16.4.6** (App Router, React Server Components, Route Handlers), React **19.2.6**, TypeScript 5.9 |
| Styling / UI | Tailwind CSS 4 (PostCSS plugin `@tailwindcss/postcss`), `lucide-react` icons, `motion` animations, `next/font/google` fonts |
| Database | PostgreSQL 16+ accessed with Drizzle ORM (`drizzle-orm/node-postgres`, `pg`); schema managed by `drizzle-kit push` |
| Queue / cache | Redis 5+ (7 recommended) via **BullMQ 5** and **ioredis** |
| Background worker | Standalone Node process `src/worker/index.ts` run with `tsx` (`npm run worker`) |
| Media processing | FFmpeg + FFprobe (must include **libass**), yt-dlp (optional, for link downloads), local `fonts/` downloaded from Google Fonts |
| Speech-to-text | Any OpenAI-compatible `/audio/transcriptions` endpoint (OpenAI, Groq, self-hosted faster-whisper / speaches) |
| LLM | Any OpenAI-compatible `/chat/completions` endpoint or Anthropic `/v1/messages` |
| Auth / crypto | Optional `APP_PASSWORD` cookie sessions, `API_KEY` bearer/x-api-key, AES-256-GCM token encryption, HMAC-SHA256 signatures (Node `crypto`) |
| Tests | Vitest (`tests/*.test.ts`) |
| Packaging / deploy | Dockerfile (multi-stage, Node 22 slim), Docker Compose (`docker-compose.yml`, `docker-compose.dev.yml`), native Windows install via `installer.bat` |
| CI | GitHub Actions (`.github/workflows/ci.yml`): typecheck, tests, lint (informational), fonts, build, Docker build |

---

## 3. System context

```
                              +-----------------------------------------------------+
                              |                  Browser (user)                     |
                              |  /  (landing)   /app (Studio)   /s/[id] (share)     |
                              +---------------------------+-------------------------+
                                                          | HTTP(S)
                                                          v
+---------------------------------------------------------------------------------------------------+
|  Next.js web app (node)                                                                           |
|                                                                                                   |
|  src/proxy.ts (auth gate: APP_PASSWORD cookie / API_KEY)                                          |
|      |                                                                                            |
|      +--> Pages / React components (RSC + client components: stage, timeline, editor, scheduler)  |
|      |                                                                                            |
|      +--> Route Handlers  /api/*                                                                  |
|             |                                                                                     |
|             +--> PostgreSQL (via Drizzle: src/db)                                                 |
|             +--> Redis (BullMQ Queue: enqueue jobs, workerCount, rate limits)                     |
|             +--> Disk (DATA_DIR: uploads, renders, sources, tmp, secret.key; FONTS_DIR)           |
|             +--> External APIs (YouTube oEmbed/captions, social OAuth + upload APIs)              |
+---------------------------------------------------------------------------------------------------+
                    |                                        ^
                    | BullMQ jobs (Redis list/wait)          | job results / errors
                    v                                        |
+---------------------------------------------------------------------------------------------------+
|  Worker process (node + tsx): src/worker/index.ts                                                 |
|    BullMQ Worker on queue "jobs" (- concurrency WORKER_CONCURRENCY, default 2)                    |
|    Repeatable job schedulers: tick (15 s), cleanup (1 h)      Reconcile loop (start + every 5 min) |
|                                                                                                   |
|  Handlers:                                                                                        |
|    process / regenerate -> pipeline.ts (source -> transcript -> clips -> autocenter enqueue)      |
|    autocenter            -> reframe.ts (motion analysis -> panX)                                  |
|    render                -> render/job.ts -> render/render.ts + render/ass.ts (FFmpeg -> MP4)     |
|    post / tick           -> social/publish.ts (render if needed -> upload -> record link)         |
|    cleanup               -> cleanup.ts (tmp, cached sources, orphan/old uploads, old renders)     |
|                                                                                                   |
|    Uses the same PostgreSQL, Redis, DATA_DIR and FONTS_DIR as the web app                         |
|    Calls ffmpeg/ffprobe, yt-dlp, Whisper API, LLM API, social platform APIs                       |
+---------------------------------------------------------------------------------------------------+
                    |                                        ^
                    v                                        |
+------------------------------+   +--------------------------+   +---------------------------------+
| PostgreSQL                   |   | Redis (5+)               |   | Shared file system (DATA_DIR)   |
| projects, clips, social_     |   | BullMQ queue "jobs",     |   | uploads/  renders/  sources/    |
| accounts, scheduled_posts,   |   | repeatable scheduler     |   | tmp/  secret.key                |
| brand_presets, renders       |   | keys, rate-limit counters|   | FONTS_DIR (fonts/)              |
+------------------------------+   +--------------------------+   +---------------------------------+
```

External services called at runtime:

| Service | Used by | Purpose |
|---|---|---|
| YouTube oEmbed / timedtext captions / thumbnail (`i.ytimg.com`) | web (through pipeline source resolution) | Title, author, duration, caption track for YouTube links |
| oEmbed / Open Graph pages (Twitter publish oEmbed, generic page fetch) | source resolution | Title/description text for X, Instagram, Facebook, TikTok, generic links |
| Whisper-compatible API (`/audio/transcriptions`) | worker | Word-level transcript for uploads and downloaded links |
| LLM endpoint (OpenAI-compatible or Anthropic) | worker | Clip selection, scoring, titles, hooks, hashtags |
| yt-dlp-supported sites | worker | Downloading the source video for links |
| Social platform APIs (Google/YouTube Data API, X API v2, TikTok Content Posting API, LinkedIn Videos/Posts, Meta Graph API for Facebook Pages & Instagram Reels) | web (OAuth) + worker (publishing) | Account connection and posting |

---

## 4. Repository layout

```
proj/
+-- installer.bat              Windows one-click installer (Method 2 in installation-guide.md)
+-- installation-guide.md      Manual + automatic installation instructions
+-- Architecture.md            This document
+-- README.md                  Project overview and quick start
+-- package.json               Scripts: dev, build, start, worker, fonts, db:push, test, typecheck, lint
+-- drizzle.config.ts          Drizzle Kit config (PostgreSQL, schema ./src/db/schema.ts)
+-- next.config.ts             Next config (serverExternalPackages: bullmq, ioredis, pg)
+-- Dockerfile                 Multi-stage production image (web + worker share the image)
+-- docker-compose.yml         Full stack: postgres, redis, migrate, web, worker
+-- docker-compose.dev.yml     Infrastructure only: postgres + redis
+-- .env.example               Documented configuration template
+-- scripts/
|   +-- fetch-fonts.mjs        Downloads caption fonts (Google Fonts) into fonts/ or FONTS_DIR
+-- src/
|   +-- proxy.ts               Next.js request gate (optional auth)
|   +-- app/                   Next.js App Router: pages, layouts, API route handlers
|   |   +-- page.tsx           Landing page
|   |   +-- login/             Login page (when APP_PASSWORD is set)
|   |   +-- app/               Studio area (layout with nav + polling tick)
|   |   |   +-- page.tsx               Studio: create project / upload
|   |   |   +-- projects/[id]/         Project workspace: progress, ranked clips
|   |   |   +-- clips/[id]/            Clip editor (stage, timeline, panels, export)
|   |   |   +-- library/               Clip library (favourites, search)
|   |   |   +-- scheduler/             Scheduled / published posts
|   |   |   +-- accounts/              Social account connections + OAuth setup hints
|   |   |   +-- insights/              Publishing analytics
|   |   |   +-- nav.tsx                Sidebar navigation + 20 s /api/posts/tick heartbeat
|   |   +-- s/[id]/            Public share/preview page for a clip
|   |   +-- api/               Route handlers (see section 7)
|   +-- components/            Client UI: stage, timeline, player, editor-panels, export-button,
|   |                          clipcard, platforms, ui, landing/{hero,sections,fx}
|   +-- lib/
|   |   +-- captions.ts        Caption fonts, presets, backgrounds, geometry (frameGeometry), cutRanges,
|   |   |                      fillers, subtitle export (SRT/VTT), time formatting
|   |   +-- fonts.ts           next/font definitions and CSS variables
|   +-- db/
|   |   +-- index.ts           Drizzle client + pg Pool singleton
|   |   +-- schema.ts          Tables and JSON types (TranscriptSeg, ClipWord, CaptionStyle, ClipEdit, ...)
|   +-- server/                Domain logic (imported by route handlers and worker)
|   |   +-- jobs.ts            BullMQ queue, priorities, enqueue/hasLiveJob/workerCount, redisUrl
|   |   +-- pipeline.ts        processProject / regenerate / generateClipsFor
|   |   +-- source.ts          Platform detection, link metadata, YouTube captions/text transcripts
|   |   +-- whisper.ts         Chunked transcription via OpenAI-compatible API
|   |   +-- llm.ts             Minimal OpenAI-compatible / Anthropic JSON client
|   |   +-- rank.ts            LLM ranking, validation, timestamp snapping, overlap helpers
|   |   +-- clipper.ts         Word reconstruction, heuristic scoring, titles, keywords, estimated clips
|   |   +-- copywriter.ts      Heuristic titles/hooks/captions for the AI Studio panel
|   |   +-- reframe.ts         Motion sampling + auto-centering a clip (autoCenterClip)
|   |   +-- reframe-math.ts    Pure math: bestWindow (activity columns), panForFocus
|   |   +-- media.ts           Spawn helpers, ffprobe probes, yt-dlp/direct downloads, upload lookup, allowlists
|   |   +-- netguard.ts        SSRF guard: DNS resolution checks, pinned safe HTTP(S) GET/download
|   |   +-- paths.ts           DATA_DIR, UPLOAD_DIR, RENDER_DIR, SOURCE_DIR, TMP_DIR, FONTS_DIR
|   |   +-- ratelimit.ts       Per-IP + global fixed-window limits (Redis with memory fallback)
|   |   +-- auth.ts            authEnabled, session cookies, API key check
|   |   +-- cleanup.ts         Scheduled disk cleanup + retention
|   |   +-- render/
|   |   |   +-- render.ts      renderClip: FFmpeg filter graph, encode, progress
|   |   |   +-- ass.ts         buildAss: ASS subtitle/hook/progress-bar script generation
|   |   |   +-- job.ts         processRender, renderFile, pruneOldRenders, specOf, stable
|   |   +-- social/
|   |       +-- crypto.ts      secretKey, encrypt/decrypt (AES-256-GCM), sign/verifySig (HMAC), seal/unseal
|   |       +-- providers.ts   OAuth config per platform, authorize URLs, token exchange/refresh, status
|   |       +-- publish.ts     Platform upload adapters, publishPost, runDuePosts, retryPost, signed render URL
|   +-- worker/
|       +-- env.ts             Loads .env.local then .env (dotenv) before anything else
|       +-- index.ts           BullMQ Worker, repeatable schedulers, reconcile loop, graceful shutdown
+-- tests/                     ass, clipper, llm, render, security (vitest)
+-- fonts/                     Caption fonts downloaded by `npm run fonts` (gitignored)
+-- .data/                     Runtime state (gitignored, created on demand)
```

---

## 5. Runtime components

The system runs as **two long-lived Node.js processes** (a third in Docker: a one-shot migration container) sharing PostgreSQL, Redis and a data directory.

### 5.1 Web application (`next dev` / `next start`)

* Renders the landing page, the Studio SPA-like pages and the public share page with React Server Components and client components.
* Owns all HTTP endpoints under `/api/*`.
* Creates database rows and enqueues background jobs; it **never** runs transcription, LLM ranking, FFmpeg or uploads-to-socials itself. Those are worker jobs.
* Reads and writes `DATA_DIR` for uploads, serving uploaded media, and streaming finished renders.
* Uses `src/proxy.ts` as its request gate (Next.js 16 "proxy", the successor of middleware).

### 5.2 Worker (`npm run worker` -> `tsx src/worker/index.ts`)

* First imports `./env` (loads `.env.local` / `.env` with dotenv, without overriding variables already present in the environment).
* Verifies FFmpeg is available; otherwise exits with `ffmpeg was not found. Install it (https://ffmpeg.org) or set FFMPEG_PATH.`
* Connects to Redis with ioredis (`maxRetriesPerRequest: null`) and creates a BullMQ `Worker` on the queue `"jobs"` with `concurrency = max(1, WORKER_CONCURRENCY || RENDER_CONCURRENCY || 2)`, `lockDuration: 60s`, `maxStalledCount: 2`.
* Dispatches jobs by name (`process`, `regenerate`, `render`, `autocenter`, `post`, `tick`, `cleanup`).
* Registers two **repeatable job schedulers** (only one instance each exists no matter how many workers run):
  * `tick` every 15 s - claims due scheduled posts and enqueues `post` jobs.
  * `cleanup` every 1 h - disk housekeeping.
* Runs **reconcile()** on startup and every 5 minutes: re-queues `projects` stuck in `processing`, `renders` stuck in `queued`/`rendering`, and `scheduled_posts` stuck in `publishing` when no live job exists for them (for example after a Redis flush, crash or restart).
* Logs `[worker] ready - N job(s) at a time on queue "jobs"`, each completed/failed job, and Redis errors.
* Handles `SIGINT`/`SIGTERM` by closing the worker gracefully.

The worker is stateless apart from the shared database, Redis and `DATA_DIR`. Several worker processes (or containers) can run in parallel; job locks in BullMQ and atomic SQL claims keep them consistent.

### 5.3 PostgreSQL

Single source of truth for projects, clips, social accounts, scheduled posts, brand presets and render jobs. Connected through a `pg.Pool` singleton in `src/db/index.ts` (cached on `globalThis` in development to survive hot reloads). Requires `DATABASE_URL`; the module throws `DATABASE_URL is required` otherwise.

### 5.4 Redis

* BullMQ queue `jobs` plus scheduler keys.
* Worker presence (used by `workerCount()` -> `/api/capabilities` and render responses).
* Fixed-window rate-limit counters (`rl:<name>:<bucket>`, best effort with 400 ms timeout and in-memory fallback).
* The web app's Redis client fails fast (`maxRetriesPerRequest: 1`, `connectTimeout: 3000`, `enableOfflineQueue: false`) so HTTP requests return a clear "queue isn't reachable" error instead of hanging when Redis is down.

### 5.5 Shared file system (`DATA_DIR`, `FONTS_DIR`)

Both processes read the same directories: uploads written by the web app are read by the worker; MP4s written by the worker are streamed by the web app; `secret.key` is shared so both can decrypt tokens/sign links. In Docker this is the `appdata` volume mounted at `/data`; natively it is `./.data` in the project folder. `FONTS_DIR` (default `./fonts`) must also be visible to the worker (baked into the Docker image at `/app/fonts`).

---

## 6. Frontend architecture

### 6.1 Pages (App Router)

| Route | Type | Description |
|---|---|---|
| `/` | Server components | Marketing landing page: `Nav`, `Hero`, `Marquee`, `HowItWorks`, `Features`, `Styles`, `SchedulerSection`, `Stats`, `EditorShowcase`, `Faq`, `FinalCta`, `Footer` (`src/components/landing/*`). |
| `/login` | Client page | Password prompt when `APP_PASSWORD` is set. Posts to `/api/login`, then redirects to the `next` query parameter (validated to be a local path) or `/app`. |
| `/app` | Studio | Create a project from a pasted link or upload a file (via `/api/upload`), shows recent projects and their processing progress. |
| `/app/projects/[id]` | Project workspace | Polls project status/stage/progress and its ranked clips; lets the user re-scan with a prompt, open clips, remake 16:9 versions, delete. |
| `/app/clips/[id]` | Clip editor | The core editing UI (`components/stage.tsx`, `timeline.tsx`, `editor-panels.tsx`, `export-button.tsx`, `platforms.tsx`): live preview of the vertical/ square/ landscape stage with CSS-rendered animated captions (same geometry as the renderer), word cut toggles, trim/split, zoom/pan, background, hook, progress bar, caption presets/styles, AI copy suggestions, auto-center, Remake 16:9, Export MP4 with progress and download, and scheduling to connected social accounts. |
| `/app/library` | Library | All generated clips with filters/search/favourites; entry point back into the editor. |
| `/app/scheduler` | Scheduler | Upcoming, publishing, published and failed posts with per-post status, error, link and retry/cancel actions. |
| `/app/accounts` | Accounts | Lists connected social accounts (via `/api/accounts`), shows which platforms are configured (`/api/social/providers`) with the env vars and Redirect URI to register, and starts the OAuth flow per platform (`/api/oauth/[platform]/start`). |
| `/app/insights` | Insights | Aggregated numbers from `/api/insights`: totals, posts, per-platform counts, score buckets, top clips. |
| `/s/[id]` | Public share page | Server-rendered clip page with `SharePlayer` (client component rendering the clip preview) and title/hashtags; accessible without login (useful for sharing previews; it does not expose finished MP4 files). |

`src/app/app/layout.tsx` + `nav.tsx` provide the authenticated app shell and sidebar. `AppNav` also sends `POST /api/posts/tick` immediately and every 20 seconds while a Studio page is open - a lightweight fallback that makes due posts publish even if the worker's 15-second scheduler tick were delayed.

### 6.2 Client-side conventions

* The editor preview and the FFmpeg renderer share geometry and timing rules from `src/lib/captions.ts` (`frameGeometry`, `cutRanges`, `PRESETS`, `CaptionStyle`, `ClipEdit`) so the preview matches the export closely.
* Preview uses browser CSS/animations (`stage.tsx`, `player.tsx`); export uses libass ASS scripts (`render/ass.ts`). Look is intentionally an approximation (see README notes).
* All interactive pages are client components talking to the JSON API with `fetch`; there are no client-side state libraries.
* UI theme uses `next/font/google` families (`src/lib/fonts.ts`) and Tailwind 4 utility classes in `src/app/globals.css`.

---

## 7. HTTP API

All route handlers live in `src/app/api/**/route.ts`, return JSON (or streams for media), and are `dynamic = "force-dynamic"`. When auth is enabled, everything except `/api/health`, `/api/login`, `/api/logout`, `/api/public/*` and `/api/media/*` requires a valid session cookie or API key (enforced in `src/proxy.ts` for `/api/:path*` and `/app/:path*`).

### 7.1 Projects & ingestion

| Method & path | Purpose |
|---|---|
| `GET /api/projects` | List projects (for the Studio history). |
| `POST /api/projects` | Create a project from a pasted `https://` link: rate limit (`projects`: 10/h), URL validation + SSRF check, platform detection, insert row with `status = queued`, enqueue `process` job (idempotency key = project id). |
| `GET /api/projects/[id]` | Project row (without full transcript) + its clips (for the workspace page polling). |
| `POST /api/projects/[id]` | Re-scan / regenerate clips with a new prompt: rate limit (`regenerate`: 30/h), enqueue `regenerate` job. |
| `DELETE /api/projects/[id]` | Delete the project; clips, renders and scheduled posts are removed by cascade. |
| `POST /api/upload` | Upload a local video (`multipart/form-data`): rate limit (`upload`: 20/h), extension allowlist (MP4/MOV/WebM/...), declared and streamed size cap `MAX_UPLOAD_MB` (default 500), streams to `DATA_DIR/uploads`, validates it is a playable video (ffprobe), returns a media URL (`/api/media/<name>`) that is then used like a pasted link. |
| `GET /api/media/[name]` | Serves an uploaded file (HTTP Range aware) for preview and for the worker's local path resolution. Public (no session) because `<video>` and the share page need it; path traversal is prevented by basename/name validation. |

### 7.2 Clips & editing

| Method & path | Purpose |
|---|---|
| `GET /api/clips` | List clips (library, joined with project info). |
| `GET /api/clips/[id]` | Clip + its project. |
| `PATCH /api/clips/[id]` | Save edits: title, start/end, style, edit settings, hashtags, favourite, word `cut` flags, etc. (validates minimum 1 s length). |
| `POST /api/clips/[id]` | Split the clip at the playhead position (`at`): left part keeps the original row, right part becomes a new clip; words are divided accordingly. |
| `DELETE /api/clips/[id]` | Delete the clip; its renders and scheduled posts are removed by cascade. |
| `POST /api/clips/[id]/autocenter` | Auto-frame the clip on the speaker. Tries synchronously if the video is local and fast; otherwise enqueues `autocenter` (rate limit `autocenter`: 60/h). Returns `{done, panX, confidence, ...}` or `{done:false, queued:true}`. |
| `POST /api/clips/[id]/remake` | "Remake as 16:9": creates landscape copies of the clip (or of the whole project's clips) with the `16:9` aspect and blurred-background/letterbox `fit`; returns new ids. |
| `GET /api/clips/[id]/copy` | Heuristic AI-copywriter output (alternative titles, hooks, per-platform captions) from `copywriter.ts`. |
| `GET /api/clips/[id]/subtitles?format=srt\|vtt` | Download the clip's captions as SRT or VTT built from word timings (`buildSubtitles`). |

### 7.3 Rendering

| Method & path | Purpose |
|---|---|
| `POST /api/clips/[id]/render` | Export MP4. Rate limit (`render`: 30/h). Verifies the clip's video can be obtained (local upload / direct link / allowed yt-dlp host with yt-dlp present). Freezes the current clip state into a `RenderSpec` (`specOf`) and stores a `renders` row (`status = queued`). If an existing queued/rendering render has the same clip + spec, it is reused. Enqueues `render` job with key = render id; returns render id and live worker count. |
| `GET /api/clips/[id]/render` | Latest render for the clip (without spec) + worker count while queued. |
| `GET /api/renders/[id]` | Render status/progress/stage/size (polled by the export button), plus worker count while queued. |
| `GET /api/renders/[id]/file` | Streams the finished MP4 (`video/mp4`, Range support for in-browser preview; `?download=1` adds `Content-Disposition: attachment; filename="<title>.mp4"`). 404 if not done, 410 if the file was pruned by retention. |
| `GET /api/public/renders/[id]?exp=...&sig=...` | Expiring HMAC-signed public link (default 1 h TTL) so Instagram can download the MP4 without a login. Invalid/expired signature or missing file -> 404. Not behind auth. |

### 7.4 Publishing & accounts

| Method & path | Purpose |
|---|---|
| `GET /api/accounts` | List connected social accounts (tokens are not exposed). |
| `POST /api/accounts` | Returns 410: accounts are linked only through each platform's OAuth sign-in. |
| `PATCH /api/accounts/[id]` | Disconnect: sets `status = disconnected` and clears the stored (encrypted) tokens. Reconnecting goes through OAuth again. |
| `DELETE /api/accounts/[id]` | Disconnect and delete an account (cascades scheduled posts). |
| `GET /api/social/providers` | Per-platform configuration status (configured or not, required env vars, redirect URI, public reachability warnings) from `providers.ts`. |
| `GET /api/oauth/[platform]/start` | Builds the platform authorize URL (PKCE where needed), sets a signed state cookie, redirects to the provider. |
| `GET /api/oauth/[platform]/callback` | Validates state, exchanges the code for tokens, fetches the channel/page/profile, encrypts tokens, upserts `social_accounts`, redirects back to the Accounts page. |
| `GET /api/posts` | List scheduled/published posts joined with account, clip and project. |
| `POST /api/posts` | Schedule a clip to one or more connected accounts at a date/time with caption and hashtags. |
| `PATCH /api/posts/[id]` | Reschedule, cancel, or retry (back to `scheduled`, due now) a post. |
| `DELETE /api/posts/[id]` | Delete a post. |
| `POST /api/posts/tick` (also `GET`) | Runs `runDuePosts()` immediately; called by the UI heartbeat and usable by an external cron. |

### 7.5 Presets, system & auth

| Method & path | Purpose |
|---|---|
| `GET /api/presets` / `POST /api/presets` | List / save brand presets (name + `CaptionStyle`). |
| `DELETE /api/presets/[id]` | Delete a brand preset. |
| `GET /api/insights` | Aggregations for the Insights page: totals, posts, per-platform breakdown, clip score buckets, top clips. |
| `GET /api/capabilities` | Live capability probe: `whisper`, `llm`, `ffmpeg`, `ytdlp`, `redis`, `renderWorkers`. Used by the installer and troubleshooting. |
| `GET /api/health` | `SELECT 1` against PostgreSQL -> `{"ok":true}` or 500 `{"ok":false}`. Public; used by Docker healthcheck and the installer. |
| `POST /api/login` | Validates `APP_PASSWORD` (timing-safe, rate limit `login`: 10 / 15 min), sets the sealed `ks_auth` cookie for 7 days. |
| `POST /api/logout` | Clears the auth cookie. |

---

## 8. Server domain modules (`src/server`)

### 8.1 Job queue - `jobs.ts`

* One queue: `JOBS_QUEUE = "jobs"`.
* Job names: `process`, `regenerate`, `render`, `autocenter`, `post`, `tick`, `cleanup`.
* Priorities (lower number is served first): `process`/`regenerate`/`autocenter`/`tick` = 1, `post` = 2, `render` = 5, `cleanup` = 9 - interactive work does not wait behind long renders.
* `enqueue(name, data, {key, delayMs})`: job id = `${name}-${key}` for idempotency, `attempts: 1`, completed jobs kept 1 h / max 500, failed jobs kept 24 h / max 500; wrapped in a 4 s timeout that throws `REDIS_DOWN` when Redis is unreachable.
* `hasLiveJob(name, key)`: checks whether a job is still waiting/active (used by reconcile and duplicate prevention).
* `workerCount()`: BullMQ `getWorkers()` (null when Redis is down).

### 8.2 Ingestion & analysis

| Module | Responsibilities |
|---|---|
| `pipeline.ts` | Orchestrates `processProject(id)`: update stage/progress -> `resolveSource` -> probe uploaded file (duration, aspect) -> Whisper if no trusted caption track and Whisper is configured (chunk progress 22-56%, fails loudly for uploads if transcription fails) -> persist transcript/source metadata -> delete old clips -> `generateClipsFor` -> enqueue `autocenter` per clip when applicable -> `status = ready`. Errors set `status = failed` with a message. `regenerate(id, prompt)` only re-runs clip generation with the stored transcript. `generateClipsFor` combines LLM ranking (`rankWithLLM`) with heuristic candidates (`detectClips`) until `clipCount` is reached, falls back to `estimatedClips` when there is too little text, rotates caption presets across clips (indices 0, 2, 1, 15), and sets `edit.hookText = hook || title`. |
| `source.ts` | `detectPlatform` classifies URLs (YouTube, Instagram, X, Facebook, TikTok, direct/uploaded file, generic link); `youtubeId` parses watch/short/live/embed URLs; `resolveSource` fetches YouTube oEmbed + captions (`youtube-transcript`) + length, X text via publish oEmbed, or Open Graph title/description for Instagram/Facebook/TikTok/other links, turning post text into a text transcript (`textToTranscript`). Non-local URLs go through `assertPublicUrl` (SSRF). |
| `whisper.ts` | `whisperConfigured`, `transcribeMedia`: extracts audio with FFmpeg, splits into 10-minute (`CHUNK_SEC = 600`) MP3 chunks in `DATA_DIR/tmp`, calls `${WHISPER_BASE_URL}/audio/transcriptions` (default OpenAI) with `response_format=verbose_json` for word timestamps, retries up to 3 times per chunk, reports per-chunk progress, returns merged `TranscriptSeg[]` with `w` word timings. |
| `llm.ts` | Minimal client: provider `openai` (`/chat/completions`) or `anthropic` (`/v1/messages`), API key/base URL/model from `LLM_*` (or `OPENAI_API_KEY`/`ANTHROPIC_API_KEY`), 180 s timeout, `extractJson` to pull the first JSON object out of model output. |
| `rank.ts` | `rankWithLLM(segs, allWords, opts)`: merges micro-segments into sentence lines, chunks the transcript to ~45k characters per LLM request, prompts for self-contained clips in `[minLen, maxLen]` with title/hook/reason/score/breakdown/hashtags, validates and clamps every value, snaps start/end timestamps to real word boundaries, de-duplicates overlapping candidates (`overlaps`), re-scores with heuristic breakdown helpers as needed. |
| `clipper.ts` | Pure word-based logic: `wordsFromSegs` (uses Whisper word timings when present, otherwise splits segment text evenly), `scoreWindow` (hook, pacing, engagement, emotion signals from keyword lists, power words, emotion words, questions/numbers), `makeTitle`, `keywordsOf`, `detectClips` (sliding-window candidate generation within length limits), `estimatedClips` (fallback evenly spaced clips from title/duration). |
| `copywriter.ts` | Heuristic `writeCopy(title, transcript, hashtags)` for alternative titles, hooks and platform-specific captions (TikTok, Instagram, YouTube, X, LinkedIn, Facebook). |

### 8.3 Media & platform helpers

| Module | Responsibilities |
|---|---|
| `media.ts` | `run()` (spawn without shell, stderr capture, timeout, friendly ENOENT message), `ffmpegAvailable`/`ytdlpAvailable` (cached probes), `probeDuration`, `probeAspect` (with rotation), `hasAudioStream`, `probeVideo` (ok/bad/unknown), `uploadedPath` (maps `/api/media/<name>` to `UPLOAD_DIR`), `assertLocalInput` (ffmpeg/ffprobe never receive URLs), `videoInput` (upload -> local cached direct download -> yt-dlp download with hash-named cache in `DATA_DIR/sources`), `transcriptionInput`, `canObtainVideo`, `ytdlpAllowed` (host allowlist + `YTDLP_EXTRA_HOSTS` + `YTDLP_ALLOW_ANY`), size caps `MAX_UPLOAD_BYTES`/`MAX_DOWNLOAD_BYTES`. |
| `netguard.ts` | SSRF protection for every server-side fetch of a user-supplied link: `isPrivateIp` (IPv4/IPv6 private, loopback, CGNAT, link-local/cloud metadata, multicast, documentation/reserved ranges), `resolvePublic` (DNS lookup + reject if any address is private), `assertPublicUrl`, `safeGet` (pins the checked IP, re-validates redirects, only ports 80/443/8080/8443), `safeText` (bounded text fetch), `downloadFile` (streams to disk with byte cap and timeout). `ALLOW_PRIVATE_URLS=1` disables the guard. |
| `ratelimit.ts` | `hit` (Redis INCR with expiry, memory fallback), `limit(req, name, max, windowSec)` -> 429 Response or null. Per-IP key from `x-forwarded-for`/`x-real-ip`, plus a looser global counter. Env overrides `RATE_<NAME>_MAX`, `RATE_<NAME>_WINDOW`; `RATE_LIMIT=0` disables. |
| `paths.ts` | Resolves `DATA_DIR` and subfolders (`uploads`, `renders`, `sources`, `tmp`) and `FONTS_DIR`. |
| `cleanup.ts` | `cleanupDisk()`: removes `tmp/` entries older than 6 h; cached `sources/` older than `SOURCE_RETENTION_DAYS` (default 7); orphaned uploads after 1 h; if `UPLOAD_RETENTION_DAYS > 0`, uploads and their projects/clips/renders older than that; old finished renders through `pruneOldRenders()`. |
| `auth.ts` | `authEnabled` (APP_PASSWORD or API_KEY set), timing-safe comparisons, `makeSession`/`validSession` (sealed cookie `ks_auth`, 7 days), `apiKeyOk` (`Authorization: Bearer` or `x-api-key`). |
| `reframe.ts` + `reframe-math.ts` | Auto-framing: samples ~4 fps grayscale 96x54 thumbnails of the clip via FFmpeg (`sampleFrames`), computes per-column motion + edge detail (`bestWindow`) and slides a crop-width window to find the action centre; `panForFocus` converts the focus into `panX`; `autoCenterClip(clipId)` updates `clips.edit.panX` and the project's probed aspect. `shouldAutoCenter` decides whether clips from a project are auto-framed after generation (uploads and direct video-file URLs always, unless `AUTOCENTER=0`; other links only when `AUTOCENTER_DOWNLOAD=1` and the video is obtainable). |

---

## 9. Background processing

### 9.1 Jobs

| Job | Enqueued by | Payload | Handler | Notes |
|---|---|---|---|---|
| `process` | `POST /api/projects`, reconcile | `{projectId}` | `processProject` | Priority 1, key = project id |
| `regenerate` | `POST /api/projects/[id]`, reconcile | `{projectId, prompt}` | `regenerate` | Re-picks clips from the stored transcript |
| `autocenter` | pipeline after clip generation, `POST /api/clips/[id]/autocenter` | `{clipId}` | `autoCenterClip` | Priority 1 |
| `render` | `POST /api/clips/[id]/render`, reconcile, publish path (inline) | `{renderId}` | `processRender` | Priority 5; progress written to `renders` |
| `post` | `runDuePosts` (tick or `/api/posts/tick`) | `{postId}` | `publishPost` | Priority 2; never retried automatically to avoid double-posting |
| `tick` | repeatable scheduler every 15 s | - | `runDuePosts` | Claims up to 20 due posts atomically (`FOR UPDATE SKIP LOCKED`) and enqueues `post` |
| `cleanup` | repeatable scheduler every 1 h | - | `cleanupDisk` | Logs only when something was removed |

### 9.2 Reliability

* **Persistence** - queue state lives in Redis; DB rows hold the authoritative status/stage/progress that the UI polls.
* **Idempotency** - deterministic BullMQ job ids (`<name>-<key>`) prevent duplicate queued work; render export dedupes against an identical queued/render in progress.
* **Crash recovery** - `reconcile()` runs at worker start and every 5 minutes: projects stuck in `processing` without a live job are re-queued; renders in `queued`/`rendering` and posts in `publishing` without live jobs are re-queued. `runDuePosts` re-claims `scheduled` posts whose enqueue failed on a Redis hiccup on the next tick.
* **Concurrency** - multiple workers scale horizontally; BullMQ lock renewal (60 s lock, 2 max stalled counts) protects against dead workers; post claiming uses row locks to be safe across workers.
* **Graceful shutdown** - SIGINT/SIGTERM close the BullMQ worker.

---

## 10. End-to-end data flows

### 10.1 Link/upload -> ranked clips (`process`)

```
User (Studio page) --POST /api/projects (link)--> projects row (queued) --enqueue "process"--> Redis "jobs"
User (Studio page) --POST /api/upload---------> .data/uploads/<file>  (then POST /api/projects with /api/media/<file>)

Worker picks "process"
  pipeline.processProject(projectId)
    stage "Fetching your video" (8%)
    source.resolveSource(sourceUrl)             [YouTube: oEmbed + captions + duration]
                                                 [X / IG / FB / TikTok / link: oEmbed/OG text, embed ref]
                                                 [file: upload path]
    if captions missing and WHISPER configured:
        stage "Transcribing every word" (22-56%)  whisper.transcribeMedia -> ffmpeg audio chunks -> Whisper API -> word-level segs
    persist platform/kind/videoRef/title/author/thumbnail/duration/transcript/transcriptSource
    stage "Picking the best moments with AI" / "Hunting for viral moments" (62%)
    generateClipsFor:
        rank.rankWithLLM (if LLM configured)  -> candidates snapped to word boundaries
        clipper.detectClips (heuristics)      -> fills missing slots
        clipper.estimatedClips                -> fallback when no transcript
        insert clips (style/preset rotation, hookText, words, hashtags, scores)
        enqueue "autocenter" per clip (when shouldAutoCenter)
    stage "Styling subtitles" (94%) -> status ready (100%)
```

The Studio polls `GET /api/projects/[id]` to show stage/progress and the resulting clips. `regenerate` repeats the clip-generation part with a user prompt.

### 10.2 Editing

`PATCH /api/clips/[id]` updates `clips` (title, style, edit, words, hashtags, favorite, start/end). Splitting creates another clip row; `remake` clones clips into 16:9 variants (`fit: "blur"`, new aspect); `autocenter` changes `edit.panX`. All of this only touches PostgreSQL; nothing is rendered until export.

### 10.3 Export (`render`)

```
Editor --> POST /api/clips/[id]/render
  checks video obtainable -> builds RenderSpec (title, start, end, words, style, edit) -> inserts renders(queued)
  --> enqueue "render" {renderId} ; UI polls GET /api/renders/[id]

Worker picks "render" -> render/job.ts processRender(renderId)
  status rendering -> media.videoInput(project) (upload | cached direct download | yt-dlp download)
  render/render.ts renderClip({spec, input, output: DATA_DIR/renders/<renderId>.mp4.part.mp4})
      cuts = cutRanges(words) -> keep intervals
      buildAss(...) -> sub.ass (captions, hook banner, progress bar) in a temp work dir
      fonts dir symlinked into work dir; ffmpeg runs with cwd = work dir
      filter_complex: trim/concat kept ranges (+ audio fades) -> scale/crop zoom+pan (or blur-fit letterbox)
                      -> optional background stack -> ass subtitles -> H.264 + AAC
      -progress pipe:1 -> onProgress -> renders.progress updates (throttled)
      rename .part.mp4 -> renders/<renderId>.mp4
  status done (100%, sizeBytes, finishedAt)   |  on error: status failed + error message (re-thrown for logs)

Browser: GET /api/renders/[id]/file (preview/download)
```

### 10.4 Scheduling & publishing (`tick` -> `post`)

```
Scheduler page --> POST /api/posts (clip + accounts + when + caption + hashtags) -> scheduled_posts(scheduled)

Worker scheduler "tick" (15 s)  or  POST /api/posts/tick (UI heartbeat)
  runDuePosts(): UPDATE ... WHERE status='scheduled' AND scheduled_at <= now() FOR UPDATE SKIP LOCKED LIMIT 20
                 -> status publishing, stage Queued -> enqueue "post" {postId}

Worker "post": publishPost(postId)
  ensureRender(clip): reuse a done render with identical stable spec + file on disk, else create render row and processRender inline
  accessTokenFor(account): decrypt access token (AES-256-GCM), refresh via refresh token when expired (re-encrypt and save)
  composeText(caption, hashtags, platform limit)
  ADAPTERS[platform](ctx): YouTube resumable upload / X chunked media upload + tweet / TikTok content posting /
                           LinkedIn videos+posts / Facebook page video / Instagram Reels container (+ signed public render URL)
  success: status published, externalUrl, publishedAt, stage note
  failure: status failed + error (max 600 chars); user can retry from the Scheduler (retryPost -> scheduled now)
```

### 10.5 Housekeeping (`cleanup`)

Hourly, the worker removes stale `tmp/` work dirs (> 6 h), cached source downloads older than `SOURCE_RETENTION_DAYS`, orphaned uploads (> 1 h) / optionally expired uploads + their projects, and finished renders older than `RENDER_RETENTION_HOURS` (also deleting the render rows). Expired render files respond 410 on download.

---

## 11. Data model (PostgreSQL)

Defined in `src/db/schema.ts` with Drizzle `pgTable`; primary keys are random UUIDs; timestamps default to now. There is no `users` table (single-tenant).

```
projects 1 --- * clips 1 --- * renders
                  |
                  +--- * scheduled_posts * --- 1 social_accounts
brand_presets (standalone)
```

| Table | Key columns | Notes |
|---|---|---|
| `projects` | `id`, `sourceUrl`, `platform` (`youtube\|instagram\|x\|facebook\|tiktok\|file\|link`), `kind` (`youtube\|file\|embed`), `videoRef` (YouTube id / file URL / embed URL), `title`, `author`, `thumbnail`, `durationSec`, `videoAspect`, `status` (`queued\|processing\|ready\|failed`), `stage`, `progress`, `prompt`, `clipLength` (`15-30\|30-60\|60-90`), `clipCount`, `transcriptSource` (`captions\|whisper\|post-text\|estimated`), `transcript` (jsonb `TranscriptSeg[]`), `error`, `createdAt` | One row per ingested video. `transcript` holds `{s, e, text, w?: {t, s, e}[]}` segments. |
| `clips` | `id`, `projectId` (FK -> projects, cascade), `title`, `reason`, `start`, `end`, `score`, `breakdown` (jsonb `{hook, pacing, engagement, emotion}`), `words` (jsonb `ClipWord[] = {t, s, e, cut?}`), `style` (jsonb `CaptionStyle`), `edit` (jsonb `ClipEdit`), `hashtags` (jsonb string[]), `favorite`, `createdAt`, `updatedAt` | The editable unit. `CaptionStyle` covers font, size, colours, active pill, stroke, background, uppercase, position, animation, words per line, shadow. `ClipEdit` covers aspect (`9:16\|1:1\|16:9`), zoom, panX (-100..100), background, hook, progress bar, captions toggle, presetId, optional `fit: cover\|blur`. |
| `renders` | `id`, `clipId` (FK -> clips, cascade), `spec` (jsonb `RenderSpec` = frozen `{title, start, end, words, style, edit}`), `status` (`queued\|rendering\|done\|failed`), `stage`, `progress`, `sizeBytes`, `error`, `createdAt`, `finishedAt` | Export jobs/history. File on disk: `DATA_DIR/renders/<id>.mp4`. `spec` is frozen at export time so later edits do not change an in-flight/old render. |
| `social_accounts` | `id`, `platform`, `handle`, `displayName`, `status` (`connected\|disconnected\|expired`), `externalId`, `avatar`, `accessToken`, `refreshToken` (AES-256-GCM ciphertext, `v1.<iv>.<tag>.<ct>`), `expiresAt`, `scopes`, `meta` (jsonb; e.g. Facebook page id / Instagram business id), `connectedAt` | Created/updated by the OAuth callback. |
| `scheduled_posts` | `id`, `clipId` (FK cascade), `accountId` (FK -> social_accounts cascade), `caption`, `hashtags` (jsonb), `scheduledAt`, `status` (`scheduled\|publishing\|published\|failed\|cancelled`), `stage`, `publishedAt`, `externalUrl`, `error`, `createdAt` | One row per clip x account schedule. |
| `brand_presets` | `id`, `name`, `style` (jsonb `CaptionStyle`), `createdAt` | Saved caption style presets. |

Schema management: `npm run db:push` (`drizzle-kit push --force`) compares `src/db/schema.ts` with the live database and applies changes; there are no SQL migration files in the repository.

---

## 12. Media & rendering internals

### 12.1 Source resolution matrix

| Source | Transcript source | Preview | Export input |
|---|---|---|---|
| YouTube link | `youtube-transcript` captions if present, else text/estimated; Whisper only when download is possible (`yt-dlp`) | YouTube thumbnail + embedded player | yt-dlp download of the video into `DATA_DIR/sources` |
| Upload (`/api/upload`) | Whisper (required for real clips; uploads fail loudly if Whisper is configured but fails; no key -> estimated clips) | `/api/media/<name>` local video | the uploaded file in `DATA_DIR/uploads` |
| Direct `.mp4`/`.webm`/`.mov`/`.m4v` link | Whisper (downloads via SSRF-guarded direct download) | remote `<video>` URL | cached direct download in `DATA_DIR/sources` |
| X post | Post text (`post-text`) | Tweet embed URL | yt-dlp (if allowed) |
| Instagram / Facebook / TikTok page | Open Graph description text or estimate | platform embed URL | yt-dlp |
| Other link | Page title/description text or estimate | generic embed | yt-dlp only when host is allowlisted (`YTDLP_EXTRA_HOSTS`, `YTDLP_ALLOW_ANY=1`) |

### 12.2 Renderer (`render/render.ts`, `render/ass.ts`)

* **Output sizes**: `9:16` -> 1080x1920, `1:1` -> 1080x1080, `16:9` -> 1920x1080, at constant `FPS`.
* **Timeline**: input is opened with `-ss start -t duration`; `cutRanges(words, end)` turns words flagged `cut: true` into ranges to remove; the remaining `keep` intervals are trimmed, audio-faded at each join, and concatenated (single full-range clips skip trim/concat).
* **Framing**: `cover` path scales so the frame covers the stage at `zoom` (1..3) and crops with `panX` (-100..100) like `frameGeometry` in the editor; `fit: "blur"` (portrait sources remade as 16:9) shows the whole frame letterboxed over a blurred, darkened, enlarged copy (`boxblur=28:3`, brightness -0.08).
* **Backgrounds**: for non-16:9 aspects with a chosen animated/patterned background, a `lavfi`-generated background strip (44% of the height) is stacked under the video.
* **Captions / hook / progress bar**: `buildAss()` generates an ASS script (styling, per-word karaoke/active-word highlight, animations, hook banner, bottom progress bar, positioned in the final frame) written to `sub.ass`; the filter `ass=filename=sub.ass:fontsdir=fonts` burns it with libass. `FONTS_DIR` is symlinked into the temporary work directory; if the directory does not exist the filter runs without `fontsdir` (system fonts).
* **Encoding**: `libx264`, preset `RENDER_PRESET` (default `veryfast`), `-crf RENDER_CRF` (default 20), `-pix_fmt yuv420p`, AAC 160 kbps 44.1 kHz stereo (a silent `anullsrc` track is added when the source has no audio), `-movflags +faststart`, written to `<output>.part.mp4` and renamed on success.
* **Safety**: FFmpeg always runs with `cwd` = a fresh `DATA_DIR/tmp/render-<uuid>` directory and only relative, escape-free paths, and only ever reads local files (`assertLocalInput`); temp dirs and partial files are removed in `finally`.
* **Progress**: ffmpeg `-progress pipe:1` lines (`out_time_us`/`out_time_ms`) are converted to percent of the expected duration and written to `renders.progress` (throttled to ~1 update per 0.8 s).
* **Fonts**: `scripts/fetch-fonts.mjs` downloads the 17 caption fonts into `FONTS_DIR`; `ASS_FONTS` maps caption font keys to family + weight for libass; the browser preview uses the same family names via CSS.

### 12.3 Auto-framing

`reframe.ts` decodes up to 45 s of the clip at 4 fps as 96x54 grayscale raw frames from FFmpeg, computes column-wise inter-frame motion and horizontal detail (`reframe-math.ts`), applies a mild centre prior and smoothing, and finds the horizontal window of the crop width with the highest activity. A confidence threshold (>= 1.3) decides whether to update `panX` (otherwise the clip stays centred). This is a lightweight heuristic, not face detection.

---

## 13. Security architecture

| Area | Implementation |
|---|---|
| Authentication | Optional. `APP_PASSWORD` enables a login page and a sealed, HMAC-signed `ks_auth` cookie (7 days, `HttpOnly`, `SameSite=Lax` as set by `/api/login`). `API_KEY` allows `Authorization: Bearer <key>` or `x-api-key`. With neither set, the app is open - intended for localhost/private networks only. |
| Request gate | `src/proxy.ts` (Next.js 16 proxy) runs for `/app/:path*` and `/api/:path*`. Public exceptions: `/login`, `/api/login`, `/api/logout`, `/api/health`, `/api/public/*`, `/api/media/*`, `/s/*`. API requests get 401 JSON; pages redirect to `/login?next=...`. Login attempts are rate limited and password comparison is timing-safe. |
| Secrets & crypto | `social/crypto.ts` derives a 256-bit key from `TOKEN_ENCRYPTION_KEY` or `AUTH_SECRET` if set, otherwise from a random secret persisted once at `DATA_DIR/secret.key` (mode 0600, shared by web and worker). It provides AES-256-GCM `encrypt/decrypt` for OAuth tokens, HMAC-SHA256 `sign/verifySig` for signed public render URLs and OAuth state, and `seal/unseal` for tamper-proof expiring cookies. Losing/rotating the secret invalidates sessions, OAuth states and stored social tokens (accounts need reconnecting). |
| OAuth | Authorization Code (+ PKCE verifier stored in a signed state cookie) through `providers.ts`; tokens encrypted at rest; expired access tokens refreshed on use with the refresh token, re-encrypted; API errors redact token-like strings before being stored/returned. |
| SSRF protection | `netguard.ts` guards every fetch of user-pasted URLs: public-IP validation after DNS resolution (IPv4 & IPv6, private/loopback/link-local/CGNAT/metadata ranges), IP pinning for the actual connection, redirect re-validation, restricted ports (80/443/8080/8443), size and time limits. `ALLOW_PRIVATE_URLS=1` disables it explicitly. |
| Local media only | FFmpeg/FFprobe never receive remote URLs (`assertLocalInput`); remote content is first downloaded through the guard into `DATA_DIR/sources`. |
| Uploads | Extension allowlist, declared + streamed byte cap (`MAX_UPLOAD_MB`, default 500), streamed to disk (not buffered), ffprobe validation that a video stream exists, stored filename sanitized; served read-only with Range support and `nosniff`. |
| yt-dlp | Limited to an allowlist of known platforms (YouTube, Instagram, TikTok, X/Twitter, Facebook) plus operator extras; public-URL check; `--no-playlist`, socket timeout, max file size, output into the hashed `sources/` cache; 30-minute timeout. |
| Rate limiting | Per-IP + global fixed windows (`ratelimit.ts`): projects 10/h, uploads 20/h, exports 30/h, regenerate 30/h, autocenter 60/h, login 10 per 15 min. Tunable via `RATE_<NAME>_MAX` / `RATE_<NAME>_WINDOW`; `RATE_LIMIT=0` turns it off. |
| Signed public links | Instagram fetches renders via `/api/public/renders/<id>?exp=&sig=`: HMAC over `render:<id>:<exp>`, default TTL 1 h, otherwise 404. |
| Data exposure | `/api/projects/[id]` omits the full transcript; `/api/renders/[id]` omits the frozen spec; account tokens are never returned by the API; `/s/[id]` renders a preview only, not the rendered MP4. |
| Container hardening | Docker runtime runs as the non-root `node` user, persists only `/data`, healthcheck via `/api/health`. |

> For any exposure beyond localhost: set `APP_PASSWORD` (and optionally `API_KEY`), set an explicit `AUTH_SECRET`/`TOKEN_ENCRYPTION_KEY`, terminate HTTPS at a reverse proxy, and set `PUBLIC_BASE_URL` to the https address.

---

## 14. On-disk layout & retention

| Path | Contents | Lifecycle |
|---|---|---|
| `DATA_DIR` (default `./.data`; `/data` in Docker) | Root of all runtime state | Must be shared between web and worker (named volume `appdata` in Compose) |
| `DATA_DIR/uploads/` | Uploaded source videos (`/api/upload`) | Orphans (> 1 h, no project references) removed by cleanup; with `UPLOAD_RETENTION_DAYS > 0` uploads and their projects/clips/renders expire after that many days |
| `DATA_DIR/sources/` | Cached yt-dlp / direct-link downloads, file name = first 16 hex chars of SHA-1(url) | Removed after `SOURCE_RETENTION_DAYS` (default 7) - re-downloadable |
| `DATA_DIR/renders/` | Finished MP4s named `<renderId>.mp4` (plus transient `.part.mp4`) | File and render row deleted after `RENDER_RETENTION_HOURS` (default 72); download then returns 410 |
| `DATA_DIR/tmp/` | Transcription audio chunks and `render-<uuid>/` work dirs (`sub.ass`, fonts symlink) | Job cleanup in `finally`; leftovers older than 6 h removed by cleanup |
| `DATA_DIR/secret.key` | Auto-generated random secret when no `AUTH_SECRET`/`TOKEN_ENCRYPTION_KEY` is configured | Created once; keep it to retain sessions/encrypted tokens |
| `FONTS_DIR` (default `./fonts`; `/app/fonts` in Docker) | Caption TTF files | Created by `npm run fonts` (at image build time in Docker) |
| `installer.log` (Windows installer) | Output of `installer.bat` | Written next to `installer.bat`, overwritten on each run |

---

## 15. Configuration model

Configuration is entirely environment-based (`.env` locally, `env_file` in Compose, `-e` in `docker run`); `.env.example` documents every variable. Precedence: real environment variables > `.env.local` > `.env` for Next.js and the worker; `drizzle-kit` reads `.env` for `npm run db:push`.

| Group | Variables (defaults) |
|---|---|
| Database | `DATABASE_URL` (`postgresql://postgres:postgres@127.0.0.1:5432/app_db`) |
| Queue | `REDIS_URL` (`redis://127.0.0.1:6379`), `WORKER_CONCURRENCY` (2; `RENDER_CONCURRENCY` is accepted as a fallback name when `WORKER_CONCURRENCY` is unset) |
| Paths | `DATA_DIR` (`./.data`), `FONTS_DIR` (`./fonts`), `FFMPEG_PATH` (`ffmpeg`), `FFPROBE_PATH` (`ffprobe`), `YTDLP_PATH` (`yt-dlp`) |
| Rendering | `RENDER_PRESET` (`veryfast`), `RENDER_CRF` (`20`), `RENDER_RETENTION_HOURS` (`72`) |
| Ingest limits | `MAX_UPLOAD_MB` (500), `MAX_DOWNLOAD_MB` (2000), `SOURCE_RETENTION_DAYS` (7), `UPLOAD_RETENTION_DAYS` (0 = keep) |
| SSRF / downloads | `ALLOW_PRIVATE_URLS` (unset = private addresses blocked), `YTDLP_EXTRA_HOSTS`, `YTDLP_ALLOW_ANY` |
| Framing | `AUTOCENTER` (`0` disables), `AUTOCENTER_DOWNLOAD` (`1` enables auto-framing for link sources when downloadable) |
| Speech-to-text | `WHISPER_BASE_URL` (default OpenAI), `WHISPER_API_KEY` (or `OPENAI_API_KEY` when no base URL), `WHISPER_MODEL` (`whisper-1`), `WHISPER_LANGUAGE` |
| LLM | `LLM_PROVIDER` (`openai` or `anthropic`), `LLM_API_KEY` (or `OPENAI_API_KEY`/`ANTHROPIC_API_KEY`), `LLM_BASE_URL`, `LLM_MODEL` (`gpt-4o-mini` / `claude-sonnet-5-5`) |
| Auth | `APP_PASSWORD`, `API_KEY`, `AUTH_SECRET` (alias `TOKEN_ENCRYPTION_KEY`) |
| Rate limits | `RATE_LIMIT` (`0` disables), `RATE_<NAME>_MAX`, `RATE_<NAME>_WINDOW` |
| Social | `PUBLIC_BASE_URL`, `YOUTUBE_CLIENT_ID`/`YOUTUBE_CLIENT_SECRET` (aliases `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`), `YOUTUBE_PRIVACY` (`public`), `X_CLIENT_ID`/`X_CLIENT_SECRET`, `FACEBOOK_APP_ID`/`FACEBOOK_APP_SECRET` (aliases `META_APP_ID`/`META_APP_SECRET`; one Meta app covers Facebook Pages and Instagram), `TIKTOK_CLIENT_KEY`/`TIKTOK_CLIENT_SECRET`/`TIKTOK_PRIVACY`, `LINKEDIN_CLIENT_ID`/`LINKEDIN_CLIENT_SECRET`. Optional version overrides (not in `.env.example`): `META_GRAPH_VERSION` (`v23.0`), `LINKEDIN_API_VERSION` (`202606`). |

---

## 16. Deployment architecture

### 16.1 Docker (full stack) - `docker-compose.yml`

```
                 +----------------------+       +----------------------+
  :3000  ----->  | web (image build)    |       | worker (same image)  |
                 | npm run start        |       | npm run worker       |
                 +----+------------+----+       +----+------------+----+
                      |            |                 |            |
                      v            v                 v            v
              +---------------+  +----------------------------+  +-------------------+
              | postgres:16   |  | redis:7 (appendonly yes)   |  | appdata volume    |
              | pgdata volume |  | redisdata volume           |  | mounted at /data  |
              +---------------+  +----------------------------+  +-------------------+
                      ^ healthy             ^ healthy
              +-------+-----------------------+---------+
              | migrate (one-shot)                       |
              | npx drizzle-kit push --force             |
              +------------------------------------------+
```

* **Image** (`Dockerfile`): multi-stage. `deps` (`npm ci`) -> `build` (`npm run fonts`, `next build` with a dummy `DATABASE_URL`) -> `runtime` on `node:22-bookworm-slim` with `ffmpeg`, `ca-certificates`, `curl`, `fontconfig`, `yt-dlp` (Linux binary from GitHub), app files copied from build, `/data` owned by `node`, runs as user `node`, exposes 3000, healthcheck `curl -fs http://127.0.0.1:3000/api/health`, command `npm run start`. Runtime env: `NODE_ENV=production`, `DATA_DIR=/data`, `FONTS_DIR=/app/fonts`, `YTDLP_PATH=/usr/local/bin/yt-dlp`, `PORT=3000`, `HOSTNAME=0.0.0.0`.
* **Compose services**: `postgres` (16, `app_db`, password `postgres`, healthcheck `pg_isready`), `redis` (7, AOF persistence, healthcheck `redis-cli ping`), `migrate` (one-shot schema push), `web` (`:3000`), `worker`. All app services use the same image, `env_file: .env` (optional), environment overrides for in-network `DATABASE_URL`/`REDIS_URL`/`DATA_DIR`, the shared `appdata` volume, and `restart: unless-stopped`. `web`/`worker` wait for `migrate` to complete and for healthy Postgres/Redis.
* **Scaling**: `docker compose up --scale worker=3` (no ports published by the worker); or raise `WORKER_CONCURRENCY` / `RENDER_CONCURRENCY`.
* **Development compose** (`docker-compose.dev.yml`): only `postgres:16` and `redis:7` with published ports, for running `npm run dev` / `npm run worker` on the host.
* **Reverse proxy**: terminate TLS in front of `web:3000` and set `PUBLIC_BASE_URL=https://...` (required for OAuth callbacks and Instagram media fetch).

### 16.2 Native Windows deployment - `installer.bat`

The installer produces the same topology without containers: Windows services for PostgreSQL and Memurai (Redis 7-compatible), native Node.js, FFmpeg/yt-dlp on `PATH`, and two console processes (`npm run worker`, `npm run dev`) started in the project folder with a shared `./.data` and `./fonts`. See `installation-guide.md` for the detailed flow.

### 16.3 Production checklist

* `npm run build` + `npm run start` (or the Docker image) instead of `npm run dev`.
* Set `APP_PASSWORD`, `API_KEY` (for scripts), `AUTH_SECRET` (`TOKEN_ENCRYPTION_KEY`) and `PUBLIC_BASE_URL` (https).
* Keep `DATA_DIR` on persistent, adequately sized storage (videos are large) and monitor disk usage / retention settings.
* Run at least one worker; scale workers for render throughput; Redis 7 with persistence recommended (the queue is authoritative for in-flight jobs, the DB for state).
* Restrict network access to PostgreSQL/Redis; only the web port should be public behind the proxy.

---

## 17. Testing and CI

`tests/` (Vitest, node environment, 60 s timeout per test):

| Test file | Covers |
|---|---|
| `clipper.test.ts` | Word reconstruction from segments, heuristic window scoring, clip detection constraints |
| `ass.test.ts` | ASS script generation/timing for captions |
| `render.test.ts` | Filter-graph construction (`videoGraph`) and a **real FFmpeg render** (auto-skipped when ffmpeg/fonts are not available) |
| `security.test.ts` | SSRF/private IP detection, netguard URL rules, crypto encrypt/decrypt/sign/seal round-trips |
| `llm.test.ts` | JSON extraction from LLM replies |

`.github/workflows/ci.yml` (on push to `main` and PRs): Ubuntu runner with Node 22, `apt install ffmpeg`, `npm ci`, `npm run typecheck`, `npm test`, `npm run lint` (informational, `continue-on-error`), `npm run fonts`, `npm run build`; then a separate job builds the Docker image without pushing.

---

## 18. Design decisions, constraints and extension points

* **Single BullMQ queue with priorities** - simplifies operations (one Redis structure, one worker command, one set of repeatable schedulers) while keeping interactive jobs ahead of renders and cleanup last.
* **DB as the status store, Redis as the work store** - the UI always polls DB rows (`stage`, `progress`, `status`); `reconcile()` bridges the two after crashes. Finished renders carry a frozen `RenderSpec`, making them reproducible and comparable via `stable()` JSON for dedupe.
* **Two-process split (web vs worker)** - heavy CPU work (FFmpeg, audio chunking, motion analysis) and slow network work (LLM, uploads) never block HTTP requests; workers scale independently and the web tier stays stateless.
* **Graceful degradation** - every optional capability is probed at runtime (`/api/capabilities`): no LLM -> heuristics; no Whisper -> captions/text/estimated clips; no yt-dlp -> uploads and direct links still export; no fonts -> system fallback font; Redis down -> clear API errors and in-memory rate limiting.
* **Single-tenant simplicity** - no user/tenant tables, optional shared-password/API-key gate. Multi-user deployments would add a `users`/session layer at `proxy.ts` and ownership columns; not part of the current design.
* **Browser preview vs libass render** - the editor preview is CSS in the browser; the export is libass. They share geometry (crop/zoom/pan, backgrounds, cut ranges, caption timing) through `src/lib/captions.ts`, but some visual effects are approximations by design (README).
* **Heuristic content analysis** - clip scoring (`clipper.ts`) and auto-framing (`reframe-math.ts`) are deterministic, dependency-free algorithms; LLM ranking is layered on top when configured. Auto-framing is motion/detail-based (not face recognition).
* **Native Windows path** - Redis 5+ is not officially available for Windows, so the installer uses **Memurai Developer** (Redis 7 API compatible) as the native Redis service, or the operator can use Docker/WSL. The installer's package detection and install logic are isolated in clearly named batch subroutines (`:scan_*`, `:install_*`) and can be extended for new prerequisites.
* **Possible extensions** - e.g. adding a new social platform (adapter in `social/publish.ts` + OAuth config in `social/providers.ts` + env vars), a new job type (name in `jobs.ts`, handler in `worker/index.ts`), new caption presets/backgrounds (`lib/captions.ts` + `render/ass.ts` + `render/render.ts`), or SQL migration files if schema evolution needs to be versioned instead of push-based.
