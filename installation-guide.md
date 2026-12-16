# Installation Guide

KS REACH AI (AI Video Repurposing Platform) turns a pasted video link or an uploaded video into ranked, captioned short clips and exports real MP4s with a background worker.

This guide covers **two ways to install and run the app on Windows**:

| | Method 1: Manual installation | Method 2: `installer.bat` |
|---|---|---|
| Who it is for | Anyone who wants full control (and users on macOS / Linux) | Windows users who want one file to do everything |
| What you do | Install each required package yourself, then run the project scripts step by step | Double-click `installer.bat` (or run it from a terminal) |
| What it installs | You install Node.js, PostgreSQL, Redis, FFmpeg, optional yt-dlp | The script scans your PC, finds what is missing, installs it, prepares `.env`, creates the database, installs npm packages, downloads fonts, pushes the schema, then starts the worker and web app |
| Requirements | Internet connection, Administrator rights for installing software | Windows 10/11, internet connection, Administrator rights (for the package installs) |
| Where to read | [Method 1](#method-1--manual-installation-step-by-step) | [Method 2](#method-2--automatic-install-with-installerbat) |

After either method you finish at the same place: the web app on `http://localhost:3000`, the worker running in its own window, and a prepared `.env` in the project folder.

---

## What the project needs

| Component | Required for | Notes |
|---|---|---|
| **Node.js 22 or newer** + npm | Running the web app, worker, scripts | CI and the Docker image use Node 22 LTS. Next.js itself needs at least 20.9, the project officially requires 22+. |
| **PostgreSQL 16+** (server) | Storing projects, clips, renders, accounts, posts, presets | The project's default connection string expects user `postgres`, password `postgres`, database `app_db` on `127.0.0.1:5432`. |
| **Redis 5.0 or newer** (7 recommended) | The BullMQ job queue used for transcription, rendering, auto-framing and scheduled posts | **The old native Redis 3.0.504 for Windows is too old** - BullMQ refuses it with `Redis version needs to be greater or equal than 5.0.0`. Use Memurai Developer (Redis 7 API compatible), Docker `redis:7`, or WSL. |
| **FFmpeg + FFprobe built with libass** | The worker (it exits on start if ffmpeg is missing) and every MP4 export | `libass` burns animated captions into the video. Gyan.dev "full" builds include it. |
| **yt-dlp** (optional) | Downloading the video of a pasted link (YouTube, Instagram, TikTok, X, Facebook, ...) | Without it, YouTube links still work with their caption track, uploads and direct `.mp4` links work, and you can still preview clips; only exporting/transcribing other links needs yt-dlp. |
| **Whisper-compatible API key or endpoint** (optional) | Word-accurate transcripts for uploads and non-YouTube links | Any OpenAI-compatible `/audio/transcriptions` endpoint: OpenAI, Groq, or a local faster-whisper / speaches server. |
| **LLM API key or endpoint** (optional) | AI-picked clips, titles, hooks and hashtags | Any OpenAI-compatible chat endpoint (OpenAI, Groq, OpenRouter, Ollama, LM Studio, vLLM, ...) or Anthropic. Without it the built-in keyword heuristics pick the clips. |
| **Social developer apps** (optional) | Publishing to YouTube, Instagram, X, Facebook, TikTok, LinkedIn | One developer app per platform, configured on the **Accounts** page. |

Everything optional can be added later by editing `.env` and restarting the app.

---

## Method 1 - Manual installation (step by step)

The steps below are written for **Windows** (PowerShell or Command Prompt). Notes for macOS/Linux are given where the commands differ.

### Step 1 - Install Node.js 22+

1. Download the current **LTS** installer from <https://nodejs.org> (choose the Windows `.msi`, x64) and run it, or use winget:

   ```powershell
   winget install --id OpenJS.NodeJS.LTS -e
   ```

2. Open a **new** terminal (so the updated `PATH` is picked up) and check:

   ```powershell
   node -v      # must print v22.x or newer
   npm -v
   ```

macOS: `brew install node@22` or the installer from nodejs.org. Linux: use NodeSource or nvm, Node 22.

### Step 2 - Install and start PostgreSQL

The app needs a running PostgreSQL server and a database (default name `app_db`).

**Option A - native Windows install**

1. Install PostgreSQL 16 or newer:

   ```powershell
   winget install --id PostgreSQL.PostgreSQL.16 -e
   ```

   The graphical installer asks for a password for the `postgres` superuser. Either use `postgres` (the project's default) or remember the password you choose - you will put it into `DATABASE_URL` in Step 7.

2. Make sure the service is running:

   ```powershell
   Get-Service postgresql*
   ```

   The service is named `postgresql-x64-16` (or `-18`, ...). If it is stopped, start it from `services.msc` or with `Start-Service postgresql-x64-16` in an Administrator terminal.

3. Create the database `app_db`. With the default password `postgres`:

   ```powershell
   & "C:\Program Files\PostgreSQL\16\bin\psql.exe" -U postgres -h 127.0.0.1 -c "CREATE DATABASE app_db;"
   ```

   If the database already exists, PostgreSQL reports an error and that is fine. You can also use **pgAdmin** (installed with PostgreSQL): right-click *Databases* -> *Create* -> *Database...* -> name `app_db`.

> `psql` is not on `PATH` in a normal terminal - call it with the full path shown above (adjust `16` to the version folder under `C:\Program Files\PostgreSQL\`).

**Option B - PostgreSQL in Docker** (see also the Docker alternative below)

```powershell
docker run -d --name reach-postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=app_db -p 5432:5432 postgres:16
```

**Option C - an existing / remote PostgreSQL**: create an empty database and use its connection string as `DATABASE_URL`. The installer script and `npm run db:push` only need a reachable database that the user in `DATABASE_URL` can create tables in.

### Step 3 - Install and start Redis 5+ (Memurai or Docker)

The queue (BullMQ) requires Redis **5.0 or newer**; Redis 7 is recommended.

**Option A - Memurai Developer (native Windows, Redis 7 API compatible)**

```powershell
winget install --id Memurai.MemuraiDeveloper -e
```

Memurai installs as a Windows service listening on `127.0.0.1:6379` and starts automatically. Check it with `Get-Service Memurai*` and, if needed, `Start-Service Memurai`.

> Memurai Developer is free for development and testing on workstations; for production use check Memurai's licensing.

**Option B - Docker Redis 7**

```powershell
docker run -d --name reach-redis -p 6379:6379 redis:7
```

**Option C - WSL / Linux / macOS**: install Redis 7 from your package manager (for example `sudo apt install redis-server`), or `brew install redis` and `brew services start redis`.

**Check Redis**

```powershell
# with a memurai/redis-cli available (Memurai installs memurai-cli.exe in C:\Program Files\Memurai)
& "C:\Program Files\Memurai\memurai-cli.exe" -h 127.0.0.1 -p 6379 ping     # -> PONG
& "C:\Program Files\Memurai\memurai-cli.exe" -h 127.0.0.1 -p 6379 info server | Select-String redis_version
```

The reported `redis_version` must be `5.x` or higher (Memurai reports a 7.x-compatible version).

> **Do not use the old `Redis.Redis` winget package (3.0.504).** It answers `PING`, but the worker crashes with `Error: Redis version needs to be greater or equal than 5.0.0 Current: 3.0.504`. If such a Redis is already running on port 6379, either stop/remove its service or install Memurai on another port and set `REDIS_URL` accordingly (see below and Step 7).

If Redis is not on the default port, give Memurai another port during installation (the installer does this for you) and set `REDIS_URL`, e.g. `REDIS_URL=redis://127.0.0.1:6380`.

### Step 4 - Install FFmpeg and FFprobe (with libass)

Both `ffmpeg` and `ffprobe` must be on `PATH`. The FFmpeg build **must include libass** because the worker burns captions with the `ass` filter.

```powershell
winget install --id Gyan.FFmpeg -e
```

Then open a new terminal and verify:

```powershell
ffmpeg -version
ffprobe -version
ffmpeg -hide_banner -filters | Select-String "libass| ass | subtitles "
```

You should see the `ass` filter listed with a description mentioning the **libass** library. Other full builds (BtbN, Homebrew's `ffmpeg`, most Linux distro builds) include libass too. If `ffmpeg -filters` does not list `ass`, captions cannot be burned in and the worker will fail exports.

If FFmpeg is installed somewhere that is not on `PATH`, set `FFMPEG_PATH` and `FFPROBE_PATH` in `.env` to the full `.exe` paths.

### Step 5 - Install yt-dlp (optional, recommended for links)

```powershell
winget install --id yt-dlp.yt-dlp -e
```

Verify with `yt-dlp --version` in a new terminal. Without yt-dlp, uploading a video file and direct video URLs still work fully; pasted YouTube links can still be analysed from their captions and previewed, but rendering a link-sourced clip needs the video file, so the export asks for yt-dlp. Set `YTDLP_PATH` in `.env` if it is not on `PATH`.

### Step 6 - Put the project on your computer and open a terminal in it

Extract the project archive (or clone the repository) so that `package.json`, `.env.example`, `scripts/`, `src/`, ... are directly inside one folder, for example `C:\Users\<you>\Downloads\proj`.

```powershell
cd C:\Users\USER\Downloads\proj
```

All commands in the following steps are run from this **project folder**.

### Step 7 - Create and configure `.env`

```powershell
Copy-Item .env.example .env        # cmd.exe: copy .env.example .env
```

Every setting is optional for a quick local start because the code has sensible defaults, but the database and Redis URLs must match your installation. Open `.env` in an editor and check / change at least:

| Setting | Default | What to set |
|---|---|---|
| `DATABASE_URL` | `postgresql://postgres:postgres@127.0.0.1:5432/app_db` | `postgresql://USER:PASSWORD@HOST:PORT/DATABASE`. If your PostgreSQL superuser password is not `postgres`, replace it (URL-encode special characters, e.g. `@` -> `%40`). |
| `REDIS_URL` | `redis://127.0.0.1:6379` | Point it at your Redis 5+ server (e.g. port 6380 if you installed Memurai on another port, or `redis://user:password@host:6379`). |
| `DATA_DIR` | `./.data` | Folder for uploads, cached downloads, temp files, finished renders and `secret.key`. The web app and the worker must use the **same** folder. Leave the default when both run from this project folder. |
| `FFMPEG_PATH` / `FFPROBE_PATH` | `ffmpeg` / `ffprobe` | Only needed if the binaries are not on `PATH`. |
| `YTDLP_PATH` | `yt-dlp` | Only needed if yt-dlp is not on `PATH`. |

Recommended optional settings (uncomment in `.env`):

| Setting | Purpose |
|---|---|
| `WHISPER_BASE_URL` + `WHISPER_API_KEY` + `WHISPER_MODEL` | Speech-to-text for uploads and non-YouTube links (OpenAI, Groq, or a local server). `WHISPER_LANGUAGE` is an optional hint. |
| `LLM_API_KEY` + `LLM_MODEL` (+ `LLM_BASE_URL`, `LLM_PROVIDER=anthropic` for Claude) | AI clip selection, titles, hooks, hashtags. Without it heuristic scores are used. |
| `APP_PASSWORD` | Shows a login page for the whole app. **Set this before exposing the app beyond your own machine.** |
| `API_KEY` | Lets scripts call the API with `Authorization: Bearer <key>` or `x-api-key: <key>`. |
| `AUTH_SECRET` (or `TOKEN_ENCRYPTION_KEY`) | Random string used to sign login cookies, sign public render links and encrypt social tokens. If empty, a random key is generated once in `<DATA_DIR>/secret.key` and shared by web app + worker. Set it explicitly for stable deployments. |
| `PUBLIC_BASE_URL` | The public `https://` address of the app; required for social OAuth callbacks and for Instagram to fetch rendered videos. |
| `RENDER_RETENTION_HOURS` | How long finished MP4s are kept (default `72`). |
| `WORKER_CONCURRENCY` | How many jobs one worker processes at the same time (default `2`). `RENDER_CONCURRENCY` is accepted as an older alias when `WORKER_CONCURRENCY` is not set. Raising it lets renders run in parallel at the cost of CPU/RAM. |
| `MAX_UPLOAD_MB` / `MAX_DOWNLOAD_MB` | Upload size cap (default 500 MB) and link download cap (default 2000 MB). |
| `SOURCE_RETENTION_DAYS` / `UPLOAD_RETENTION_DAYS` | Cleanup of cached link downloads (default 7 days) and uploads (default 0 = keep). |

Social publishing keys (`YOUTUBE_CLIENT_ID`, `X_CLIENT_ID`, `META`/`FACEBOOK_APP_ID`, `TIKTOK_CLIENT_KEY`, `LINKEDIN_CLIENT_ID`, ... and their secrets) are only needed if you want to post clips. Create one developer app per platform and register the Redirect URI shown on the **Accounts** page (`<PUBLIC_BASE_URL>/api/oauth/<platform>/callback`).

> `.env` is loaded by Next.js, by the worker (`.env.local` wins over `.env`) and by `drizzle-kit` (`npm run db:push`). Already-exported shell variables take precedence over `.env` in the worker.

### Step 8 - Install npm dependencies

```powershell
npm install
```

or, for a reproducible install from `package-lock.json`:

```powershell
npm ci
```

This downloads Next.js 16, React 19, Drizzle ORM, BullMQ/ioredis, `tsx`, `pg`, etc. into `node_modules` (a few minutes on the first run).

### Step 9 - Create the database tables

```powershell
npm run db:push
```

This runs `drizzle-kit push --force` using `DATABASE_URL` from `.env` and creates / updates the tables `projects`, `clips`, `social_accounts`, `scheduled_posts`, `brand_presets` and `renders` in `app_db`. Re-run it whenever you update the project, it is safe on an existing database.

If you see `password authentication failed for user "postgres"`, fix `DATABASE_URL` in `.env` (or create the database/user as described in Step 2).

### Step 10 - Download the caption fonts

```powershell
npm run fonts
```

`scripts/fetch-fonts.mjs` downloads the 17 caption typefaces (Anton, Bangers, Montserrat, Poppins, Permanent Marker, Bebas Neue, Oswald, Playfair Display, Pacifico, Lobster, Rubik Mono One, Archivo Black, Luckiest Guy, Press Start 2P, Caveat, Inter, Bricolage Grotesque) from the Google Fonts GitHub repository into `./fonts` (or `FONTS_DIR`). These font files are what libass uses to burn captions into exported MP4s. The UI still works without them, but exports fall back to a system font; re-run `npm run fonts` if the download failed (for example without internet).

### Step 11 - Start the worker (terminal 1)

Open a terminal in the project folder and run:

```powershell
npm run worker
```

Expected output:

```
[worker] ready - 2 job(s) at a time on queue "jobs"
```

The worker executes all background jobs: analysing/transcribing projects, AI/heuristic clip picking, auto-framing, rendering MP4s, publishing scheduled posts, the 15-second post tick and the hourly disk cleanup. **Keep this window open.**

If the worker exits immediately:

| Message | Fix |
|---|---|
| `ffmpeg was not found. Install it (https://ffmpeg.org) or set FFMPEG_PATH.` | FFmpeg is not on `PATH` (Step 4). Open a new terminal or set `FFMPEG_PATH` in `.env`. |
| `Redis version needs to be greater or equal than 5.0.0 Current: 3.0.504` | You are running the old Redis 3.0 - install Memurai Developer / Redis 7 and point `REDIS_URL` at it (Step 3). |
| `ECONNREFUSED 127.0.0.1:6379` | Redis is not running or `REDIS_URL` is wrong. |
| Database connection errors | PostgreSQL service is stopped or `DATABASE_URL` in `.env` is wrong. |

### Step 12 - Start the web app (terminal 2)

Open a **second** terminal in the project folder (leave the worker running) and run:

```powershell
npm run dev
```

Next.js prints `Local: http://localhost:3000`. Open <http://localhost:3000> in your browser. You can also click **Open Studio** / go to <http://localhost:3000/app>.

**Production-style local run** (optional, faster page loads, no hot reload):

```powershell
npm run build
npm run start
```

`npm run build` needs a valid `DATABASE_URL` (it is read while Next.js collects page data; any syntactically valid URL works at build time, the real one is used at runtime). Run the worker the same way (`npm run worker`).

If port 3000 is busy, start the dev server on another port with `npm run dev -- -p 3001` (then open `http://localhost:3001`).

### Step 13 - Verify the installation

1. **Health check** - open <http://localhost:3000/api/health> or:

   ```powershell
   Invoke-RestMethod http://localhost:3000/api/health
   # ok : True
   ```

   `{"ok":true}` means the web app can reach PostgreSQL.

2. **Capabilities** - open <http://localhost:3000/api/capabilities>:

   ```json
   { "whisper": false, "llm": false, "ffmpeg": true, "ytdlp": true, "redis": true, "renderWorkers": 1 }
   ```

   | Field | Meaning |
   |---|---|
   | `ffmpeg` | FFmpeg is executable by the server process |
   | `ytdlp` | yt-dlp is available (downloads for pasted links) |
   | `whisper` | a Whisper endpoint/key is configured |
   | `llm` | an LLM key/endpoint is configured |
   | `redis` | Redis is reachable from the web app |
   | `renderWorkers` | how many worker processes are attached; `0` means the web app cannot see your worker |

3. **End-to-end test** - in the Studio, paste a YouTube link that has captions (or upload a short MP4). The project moves through *Queued -> Fetching your video -> Picking the best moments -> Ready* and shows ranked clips. Open a clip in the editor and click **Export MP4**: the render job is processed by the worker and the finished file is offered by `/api/renders/<id>/file` (also previewed in the browser). If export stays *queued*, the worker is not running or cannot reach Redis - check the worker window.

4. Open the **Accounts** page to see which social platforms are configured, and the **Clip Library / Scheduler / Insights** pages to confirm navigation works.

### Step 14 - (Optional) Connect social accounts

1. Create a developer app for the platform(s) you want (Google Cloud -> YouTube Data API v3 + OAuth client; developer.x.com -> OAuth 2.0; Meta app -> Facebook Pages + Instagram; developers.tiktok.com -> Login Kit + Content Posting API; LinkedIn -> Sign In with LinkedIn (OIDC) + Share on LinkedIn).
2. Put the client id/secret into `.env` (`YOUTUBE_CLIENT_ID`/`YOUTUBE_CLIENT_SECRET`, `X_CLIENT_ID`/`X_CLIENT_SECRET`, `FACEBOOK_APP_ID`/`FACEBOOK_APP_SECRET`, `TIKTOK_CLIENT_KEY`/`TIKTOK_CLIENT_SECRET`, `LINKEDIN_CLIENT_ID`/`LINKEDIN_CLIENT_SECRET`).
3. Set `PUBLIC_BASE_URL` to the address the platform (and Instagram's servers) can reach. Instagram requires a public `https://` URL because it downloads the MP4 from a signed link.
4. Register the redirect URI shown on the **Accounts** page: `<PUBLIC_BASE_URL>/api/oauth/<platform>/callback`.
5. Restart the web app and the worker, then use **Connect** on the Accounts page.

Note the platform caveats from the README: unverified Google apps can only upload private YouTube videos, unaudited TikTok apps can only post privately, LinkedIn needs the *Share on LinkedIn* product (API version via `LINKEDIN_API_VERSION`), and Facebook Pages / Instagram may need Meta app review.

### Step 15 - (Optional) Run the test suite and checks

```powershell
npm test            # vitest: clip scoring, captions, render filter graph + a real ffmpeg render (auto-skips without ffmpeg), SSRF guard, crypto, ASS timing
npm run typecheck   # tsc --noEmit
npm run lint        # eslint
```

The real ffmpeg render test uses the caption fonts and ffmpeg, so run `npm run fonts` first.

---

## Method 2 - Automatic install with `installer.bat`

`installer.bat` lives in the project root next to `package.json` and `.env.example`. It is a self-contained Windows batch script for the **native Windows** setup (it does not need Docker).

### How to run it

**Double-click `installer.bat`** in Explorer, or run it from a terminal:

```bat
cd C:\Users\USER\Downloads\proj
installer.bat
```

The script checks for Administrator rights and, if it does not have them, asks Windows for elevation (UAC prompt). Administrator rights are needed to install missing system packages and to start Windows services. Please accept the prompt - the elevated window continues the installation.

When it finishes, the console shows a summary and **two new windows** are opened:

* `AI Video Platform - Worker` - running `npm run worker`
* `AI Video Platform - Web` - running `npm run dev`

and your browser opens <http://localhost:3000>. To stop the app, close those two windows.

### What `installer.bat` does, step by step

The console output is mirrored into `installer.log` in the project folder.

#### Step 1/5 - Scanning the computer

It refreshes `PATH` from the registry (plus the original terminal `PATH`), and looks for every required package:

| Package | Required | How it is detected |
|---|---|---|
| Node.js 22+ | yes | `node -v` (on `PATH` or `%ProgramFiles%\nodejs\node.exe`); major version must be >= 22 |
| npm | yes | `npm -v` |
| FFmpeg | yes | `ffmpeg -version` (found via `PATH`, WinGet links / WinGet package folder, or `%LOCALAPPDATA%\Programs\ffmpeg`) **and** the filter list must mention `libass` |
| FFprobe | yes | `ffprobe -version` (ships with FFmpeg) |
| PostgreSQL | yes | the host/port from `DATABASE_URL` (default `127.0.0.1:5432`) accepts connections; checks the `postgresql*` Windows service if the port is closed; reports `EXTERNAL` if `DATABASE_URL` points to a remote host |
| Redis 5+ | yes | `INFO server` through `memurai-cli`/`redis-cli` (or the plain port check when no CLI is available); reports `OLD` for Redis 3.x, checks the `Memurai*`/`Redis` service if stopped, reports `EXTERNAL` for a remote `REDIS_URL` |
| yt-dlp | optional | `where yt-dlp` / `%LOCALAPPDATA%\Programs\yt-dlp\yt-dlp.exe` |
| winget | - | shown as available / not found; needed for automatic installs |

The result is printed as a small table, for example:

```
 Node.js 22+    : OK  v24.16.0
 npm            : 11.17.0
 FFmpeg         : OK  9.0
 FFprobe        : OK
 PostgreSQL     : OK  host 127.0.0.1 port 5432
 Redis 5+       : OLD  3.0.504  host 127.0.0.1 port 6379
 yt-dlp         : MISSING  optional
 winget         : available
```

It also creates `.env` from `.env.example` if you do not have one yet (an existing `.env` is never overwritten), and reads `DATABASE_URL` and `REDIS_URL` from it.

#### Step 2/5 - Installing missing packages

For each missing package the installer first tries **winget** silently, then retries with the normal installer UI if that failed, and finally falls back to a **direct download** where possible:

| Missing package | winget package id | Direct download fallback (if winget is unavailable or failed) |
|---|---|---|
| Node.js (< 22 or missing) | `OpenJS.NodeJS.LTS` | Downloads the current Node.js LTS `.msi` from nodejs.org and installs it silently |
| FFmpeg (missing or without libass) | `Gyan.FFmpeg` | Downloads the Gyan.dev full build zip (with libass), extracts it to `%LOCALAPPDATA%\Programs\ffmpeg`, adds it to `PATH`, and pins `FFMPEG_PATH` / `FFPROBE_PATH` in `.env` |
| PostgreSQL | `PostgreSQL.PostgreSQL.16` | No direct fallback (needs winget) - installs unattended with superuser password `postgres` and the port from `DATABASE_URL`; if that fails, retries the standard winget install (interactive installer window) |
| Redis 5+ | `Memurai.MemuraiDeveloper` (only when port 6379 is free) | Downloads the Memurai Developer `.msi` and installs it silently on the chosen port, adds it to `PATH` |
| yt-dlp (optional, skipped with `--skip-optional`) | `yt-dlp.yt-dlp` | Downloads `yt-dlp.exe` into `%LOCALAPPDATA%\Programs\yt-dlp`, adds it to `PATH` |

Special handling:

* **Existing services** - if PostgreSQL or Redis/Memurai is installed but its Windows service is stopped, the installer starts the service instead of installing anything.
* **Old Redis (3.0.504) already running on 6379** - the old Redis is left untouched. The installer picks a free port starting at **6380**, installs **Memurai Developer** (Redis 7 compatible) on that port, and updates `REDIS_URL` in `.env` to `redis://127.0.0.1:<port>`. If port 6379 is free, Memurai is installed on the default port instead.
* **Remote database / Redis** - if `DATABASE_URL` or `REDIS_URL` in your `.env` points at another host, that package is reported as `EXTERNAL` and nothing is installed or started for it locally.
* **Newly installed tools** - `PATH` is refreshed and the whole scan runs again so the final table reflects what is really installed. A summary is printed; if a required package is still missing the installer stops, tells you which one and points to the manual steps above.

#### Step 3/5 - Installing project dependencies

Runs `npm ci --no-audit --no-fund` in the project folder (falls back to `npm install` if `npm ci` fails). If `node_modules` was already installed, this step is skipped.

#### Step 4/5 - Preparing the database and the project

1. **Database** - connects with `DATABASE_URL` from `.env` (default `postgresql://postgres:postgres@127.0.0.1:5432/app_db`).
   * If the database `app_db` (the name in the URL) exists and is reachable, it continues.
   * If the database does not exist yet, it connects to the maintenance database `postgres` with the same credentials and runs `CREATE DATABASE app_db`.
   * If it cannot connect (for example because your PostgreSQL password is not `postgres`), it asks for the **password of the PostgreSQL user `postgres`** or a complete `DATABASE_URL` starting with `postgresql://`. Entering a password builds `postgresql://postgres:<password>@127.0.0.1:5432/app_db` (special characters are URL-encoded). You can retry as often as needed. The working URL is written back to `DATABASE_URL` in `.env`.
2. **`npm run fonts`** - downloads the caption fonts into `./fonts`. A failure is only a warning; captions then fall back to a system font until you run `npm run fonts` successfully.
3. **`npm run db:push`** - creates / updates the tables using the prepared `DATABASE_URL`. If it fails, the last lines of `installer.log` are printed and the installer stops.

#### Step 5/5 - Starting the application

* If something is already listening on port **3000** and it answers `/api/health`, the installer assumes the app is already running and simply opens the browser.
* If another program occupies port 3000, it picks the next free port (3001, 3002, ...) and starts the web app there with `npm run dev -- -p <port>`; the summary shows the right URL.
* Otherwise it opens two console windows in the project folder:
  * **AI Video Platform - Worker** -> `npm run worker`
  * **AI Video Platform - Web** -> `npm run dev`
* It waits (up to about 3 minutes) until `http://localhost:3000/api/health` answers `{"ok":true}`, then queries `/api/capabilities` and prints the capabilities line (`ffmpeg=... redis=... renderWorkers=... whisper=... llm=... ytdlp=...`), and opens the app in your default browser.

> `renderWorkers=1` (or more) confirms that the worker window is connected to Redis. `whisper=false` / `llm=false` only mean that no Whisper / LLM keys are configured yet - add them to `.env` and restart the two windows to enable those features. `ytdlp=false` means link downloads are unavailable (upload files instead).

### Command-line options

```bat
installer.bat [options]
```

| Option | Effect |
|---|---|
| `--no-run` | Scan, install, and prepare `.env`/database/npm/fonts/tables, but do **not** start the worker and web app |
| `--yes`, `-y` | Answer "Yes" to every prompt (for example retry prompts) and do not pause at the end |
| `--skip-optional` | Do not install optional packages (currently yt-dlp) |
| `--no-elevate` | Do not request Administrator rights. Missing system packages cannot be installed automatically; useful when everything except the project setup is already installed |
| `--help` | Show usage and exit |

### After the automatic install

* **Everyday start** - if the two windows were closed, start the app again by opening two terminals in the project folder (or just run `installer.bat --no-elevate --yes`; it skips everything that is already done and starts both windows):

  ```powershell
  npm run worker      # terminal 1
  npm run dev         # terminal 2  -> http://localhost:3000
  ```

* **Enable AI features** - open `.env`, uncomment and fill `WHISPER_*` and `LLM_*` keys (see Step 7 of Method 1), then close and reopen the two app windows.
* **Production use** - the installer starts the development server (`npm run dev`). For a production deployment run `npm run build` then `npm run start`, set `APP_PASSWORD` and `API_KEY`/`AUTH_SECRET`, put the app behind HTTPS and set `PUBLIC_BASE_URL` - or use Docker (below).
* **Logs** - `installer.log` in the project folder contains the full installer output including winget / npm / db:push output. Each app window also shows its own log; the worker logs every job it processes.
* **Re-running** - the installer is idempotent. It re-uses `.env`, `node_modules`, the database and existing services, and only installs what is still missing. Run it again after pulling project updates to re-run `npm run db:push`.
* **Uninstalling** - delete the project folder (and optionally `%LOCALAPPDATA%\Programs\ffmpeg`, `%LOCALAPPDATA%\Programs\yt-dlp` if they were installed by the script). System packages can be removed with `winget uninstall <id>` (for example `winget uninstall Memurai.MemuraiDeveloper`, `winget uninstall PostgreSQL.PostgreSQL.16`, `winget uninstall Gyan.FFmpeg`) or via *Settings -> Apps*. PostgreSQL and Memurai services are also listed in *Services*.

### Installer troubleshooting

| Symptom | What to do |
|---|---|
| `Elevation was cancelled or failed.` | Right-click `installer.bat` -> *Run as administrator*, or run `installer.bat --no-elevate` if all packages are already installed. |
| Scan shows `winget : not found` | Install *App Installer* from the Microsoft Store (provides `winget`), or install the packages manually with Method 1. The script still uses direct downloads for Node.js, FFmpeg, Memurai and yt-dlp, but not for PostgreSQL. |
| `PostgreSQL is not running` even after install | Open *Services* (`services.msc`), start the `postgresql-x64-*` service, then run the installer again. Check the end of `installer.log` for the PostgreSQL installer output. |
| Installer keeps asking for the PostgreSQL password | Use the password chosen when PostgreSQL was installed. If you do not know it, reset it (pgAdmin -> user `postgres` -> properties) or create a new user/database and paste a full `postgresql://user:password@host:5432/db` URL. |
| `npm ci` / `npm install` failed | Check the internet connection, a proxy, or disk space; the last log lines are printed and stored in `installer.log`. Delete the `node_modules` folder and run the installer again. |
| Web app did not answer within 3 minutes | Look at the `AI Video Platform - Web` window - usually port 3000, a missing `.env` value or a database problem. The dev server compile can take a while on the first run. |
| Worker window shows a Redis version error | An old Redis 3.x is still being used: check `REDIS_URL` in `.env` (it must point to the port Memurai was installed on, e.g. `6380`) and reconnect. |
| Captions look like a plain system font in exported MP4s | Run `npm run fonts` in the project folder so the caption fonts are present in `./fonts`, then export again. |

---

## Docker alternative (manual)

If you prefer containers, the project ships a `Dockerfile` and two compose files. Docker Desktop (or Docker Engine + Compose) replaces the manual Node/PostgreSQL/Redis/FFmpeg/yt-dlp/fonts installation.

**Infrastructure only** - Postgres 16 + Redis 7 in Docker, app and worker on the host:

```powershell
Copy-Item .env.example .env
docker compose -f docker-compose.dev.yml up -d
npm install
npm run db:push
npm run fonts
npm run dev        # terminal 1
npm run worker     # terminal 2
```

**Everything in Docker** - Postgres, Redis, a one-shot schema migration, the web app and the worker (FFmpeg, yt-dlp and fonts are baked into the image; web and worker share the `appdata` volume mounted at `/data`):

```powershell
Copy-Item .env.example .env      # optional keys; setting APP_PASSWORD is a good idea
docker compose up --build        # web -> http://localhost:3000
```

* Scale renders with `docker compose up --scale worker=3`.
* Behind a reverse proxy set `PUBLIC_BASE_URL` to the public `https://` address.
* The image runs `npm run start` in production mode; `docker compose` passes the environment from `.env` to both `web` and `worker`.

---

## Quick reference

### npm scripts

| Script | Command | Purpose |
|---|---|---|
| `npm run dev` | `next dev` | Development web server on <http://localhost:3000> |
| `npm run build` | `next build` | Production build |
| `npm run start` | `next start` | Serve the production build |
| `npm run worker` | `tsx src/worker/index.ts` | Background worker (jobs, schedulers, cleanup) |
| `npm run fonts` | `node scripts/fetch-fonts.mjs` | Download caption fonts into `fonts/` (`FONTS_DIR`) |
| `npm run db:push` | `drizzle-kit push --force` | Create/update the PostgreSQL schema |
| `npm test` | `vitest run` | Unit/integration tests incl. a real ffmpeg render |
| `npm run typecheck` | `tsc --noEmit` | TypeScript check |
| `npm run lint` | `eslint .` | Lint |

### Useful URLs

| URL | Purpose |
|---|---|
| `http://localhost:3000/` | Landing page |
| `http://localhost:3000/app` | Studio (create projects, upload) |
| `http://localhost:3000/app/library` | Clip library |
| `http://localhost:3000/app/scheduler` | Scheduled posts |
| `http://localhost:3000/app/accounts` | Connected social accounts & OAuth setup |
| `http://localhost:3000/app/insights` | Publishing insights |
| `http://localhost:3000/api/health` | DB health check (`{"ok":true}`) |
| `http://localhost:3000/api/capabilities` | What this install can do right now |

### Common problems and fixes

| Symptom | Cause / fix |
|---|---|
| `DATABASE_URL is required` | `.env` is missing or `DATABASE_URL` is not set. Copy `.env.example` to `.env` (Step 7). |
| `password authentication failed for user "postgres"` | Wrong password in `DATABASE_URL`, or the role does not exist. Update the URL (URL-encode the password) and retry. |
| `3D000 database "app_db" does not exist` | Create the database (Step 2), start the installer, or let the installer's database step create it. |
| `ECONNREFUSED` on port 5432 / 6379 | PostgreSQL / Redis is not running, or the host/port in `.env` is wrong. Start the service or fix the URL. |
| `Redis version needs to be greater or equal than 5.0.0` | Old Redis 3.0.504 in use. Install Memurai Developer or Redis 7 and set `REDIS_URL` to it. |
| `ffmpeg was not found` / `"ffmpeg" is not installed or not on PATH` | Install FFmpeg (Step 4), open a new terminal, or set `FFMPEG_PATH`/`FFPROBE_PATH`. |
| Exports fail with a filter / libass error | Your FFmpeg build has no `ass` filter. Install a build with libass (Gyan.dev full / BtbN / distro build). |
| Export stays "queued" forever | The worker is not running or cannot reach Redis. Check `npm run worker` output and `/api/capabilities` (`renderWorkers`). |
| Transcription / AI picking is skipped | No `WHISPER_*` / `LLM_*` configured - expected; heuristics are used instead. Check `/api/capabilities`. |
| "Exporting links needs yt-dlp installed on the server" | Install yt-dlp (Step 5) or upload the video file instead. |
| Port 3000 already in use | Stop the other program or run `npm run dev -- -p 3001` (the installer does this automatically when needed). |
| Social "Connect" says OAuth is not configured | The platform's client id/secret is missing from `.env`, or `PUBLIC_BASE_URL`/redirect URI does not match the developer console. |
| Captions in the browser look right but differ slightly in the MP4 | Expected: the editor preview uses browser CSS while the MP4 is rendered by ffmpeg/libass (for example the active-word pill becomes a rounded outline, glow shadows are blurred copies). |

For a deeper look at how the pieces fit together, see [Architecture.md](./Architecture.md).
