@echo off
setlocal EnableExtensions EnableDelayedExpansion
title AI Video Repurposing Platform - Installer

rem ============================================================================
rem  AI Video Repurposing Platform - Windows installer (Method 2)
rem
rem  What it does:
rem    1. Scans this PC for the packages the project needs to install and run:
rem         required : Node.js 22+, npm, FFmpeg + FFprobe (with libass),
rem                    PostgreSQL server, Redis-compatible server (Redis 5+)
rem         optional : yt-dlp (lets pasted links be downloaded)
rem    2. Installs whatever is missing (winget first, direct download fallback).
rem    3. Prepares the project: .env, npm packages, caption fonts, database
rem       and tables.
rem    4. Starts the worker and the web app, then opens http://localhost:3000
rem
rem  Usage:  double-click installer.bat   (it asks for Administrator rights)
rem  Flags:  --no-run         install and configure only, do not start the app
rem          --yes, -y        answer Yes to every prompt
rem          --skip-optional  do not install optional packages (yt-dlp)
rem          --no-elevate     do not ask for Administrator rights (no installs)
rem          --help           show this help
rem
rem  Log file: installer.log (next to this script)
rem ============================================================================

cd /d "%~dp0"
set "ROOT=%CD%"
set "LOG=nul"
set "ENV_FILE=%ROOT%\.env"
set "ENV_EXAMPLE=%ROOT%\.env.example"
set "TMPD=%TEMP%\ai-video-installer"
set "FLAG_NO_RUN=0"
set "FLAG_YES=0"
set "FLAG_SKIP_OPTIONAL=0"
set "FLAG_NO_ELEVATE=0"
set "IS_ELEVATED=0"

rem ---------------------------------------------------------------- arguments
:parse_args
if "%~1"=="" goto :args_done
if /i "%~1"=="--elevated" (
  set "IS_ELEVATED=1"
  shift
  goto :parse_args
)
if /i "%~1"=="--no-run" (
  set "FLAG_NO_RUN=1"
  shift
  goto :parse_args
)
if /i "%~1"=="--yes" (
  set "FLAG_YES=1"
  shift
  goto :parse_args
)
if /i "%~1"=="-y" (
  set "FLAG_YES=1"
  shift
  goto :parse_args
)
if /i "%~1"=="--skip-optional" (
  set "FLAG_SKIP_OPTIONAL=1"
  shift
  goto :parse_args
)
if /i "%~1"=="--no-elevate" (
  set "FLAG_NO_ELEVATE=1"
  shift
  goto :parse_args
)
if /i "%~1"=="--help" goto :usage
if /i "%~1"=="-h" goto :usage
if /i "%~1"=="/?" goto :usage
call :say "[FAIL] Unknown option: %~1"
goto :usage

:usage
call :say ""
call :say "AI Video Repurposing Platform - installer"
call :say ""
call :say "  installer.bat                 scan, install missing packages, set up and start the app"
call :say "  installer.bat --no-run        install and set up only"
call :say "  installer.bat --yes           answer Yes to all prompts"
call :say "  installer.bat --skip-optional skip yt-dlp"
call :say "  installer.bat --no-elevate    run without Administrator rights (no package installs)"
call :say "  installer.bat --help          show this help"
call :say ""
call :say "See installation-guide.md for the manual method."
if /i "%IS_ELEVATED%"=="1" pause
exit /b 0

:args_done

rem ------------------------------------------------------------- elevation
if "%FLAG_NO_ELEVATE%"=="1" goto :skip_admin
net session >nul 2>&1
if not errorlevel 1 goto :is_admin
if "%IS_ELEVATED%"=="1" goto :is_admin
set "SELF=%~f0"
set "ELEV_ARGS=--elevated %*"
echo [INFO] Administrator rights are needed to install missing system packages.
echo [INFO] Requesting elevation - please confirm the Windows prompt...
powershell -NoProfile -ExecutionPolicy Bypass -Command "try { Start-Process -FilePath $env:SELF -ArgumentList $env:ELEV_ARGS -Verb RunAs -ErrorAction Stop; exit 0 } catch { exit 1 }"
if errorlevel 1 goto :elev_failed
exit /b 0

:elev_failed
echo [FAIL] Elevation was cancelled or failed.
echo [INFO] Right-click installer.bat and choose "Run as administrator".
echo [INFO] Or run: installer.bat --no-elevate   to skip system package installs.
pause
exit /b 1

:skip_admin
echo [INFO] Running without elevation - missing system packages cannot be installed automatically.
:is_admin
cd /d "%~dp0"
set "ROOT=%CD%"
set "LOG=%ROOT%\installer.log"
set "ENV_FILE=%ROOT%\.env"
set "ENV_EXAMPLE=%ROOT%\.env.example"

rem ------------------------------------------------------------- start
> "%LOG%" echo Installer started %DATE% %TIME%
call :banner

if not exist "%ROOT%\package.json" goto :pre_pkg
if not exist "%ENV_EXAMPLE%" goto :pre_env
goto :pre_ok
:pre_pkg
call :err "package.json was not found next to installer.bat. Keep installer.bat in the project folder."
goto :abort
:pre_env
call :err ".env.example is missing from the project folder."
goto :abort
:pre_ok

if exist "%TMPD%" rd /s /q "%TMPD%" >nul 2>&1
mkdir "%TMPD%" >nul 2>&1

rem Make sure .env exists so detected settings can be saved into it.
if exist "%ENV_FILE%" goto :env_present
copy /y "%ENV_EXAMPLE%" "%ENV_FILE%" >nul
call :ok "Created .env from .env.example"
goto :env_ready
:env_present
call :ok "Using the existing .env"
:env_ready
call :load_env
call :parse_redis_url
call :parse_pg_url

rem ------------------------------------------------------------- scan
set "WINGET="
for /f "delims=" %%i in ('where winget 2^>nul') do if not defined WINGET set "WINGET=%%i"

call :step "Step 1/5 - Scanning this computer"
call :scan_all
call :print_scan

rem ------------------------------------------------------------- install
call :step "Step 2/5 - Checking required packages and installing what is missing"
call :install_node
call :install_ffmpeg
call :install_postgres
call :install_redis
call :install_ytdlp

call :refresh_path
call :scan_all
call :say ""
call :print_scan

set "BLOCKED=0"
if "!NODE_STATE!"=="OK" goto :v_npm
call :err "Node.js 22+ is missing. Install it from https://nodejs.org and run installer.bat again."
set "BLOCKED=1"
:v_npm
if defined NPM_VER goto :v_ff
call :err "npm is missing. Reinstall Node.js from https://nodejs.org and run installer.bat again."
set "BLOCKED=1"
:v_ff
if "!FFMPEG_STATE!"=="OK" goto :v_ffp
call :err "FFmpeg with libass is missing. Install it from https://ffmpeg.org (or run: winget install Gyan.FFmpeg) and run installer.bat again."
set "BLOCKED=1"
:v_ffp
if "!FFPROBE_STATE!"=="OK" goto :v_pg
call :err "FFprobe is missing. It ships with FFmpeg - install a full FFmpeg build."
set "BLOCKED=1"
:v_pg
if "!PG_STATE!"=="OK" goto :v_pgx
if "!PG_STATE!"=="EXTERNAL" goto :v_redis
call :err "PostgreSQL is not running. Install PostgreSQL 16+ (winget install PostgreSQL.PostgreSQL.16) and run installer.bat again."
set "BLOCKED=1"
goto :v_redis
:v_pgx
:v_redis
if "!REDIS_STATE!"=="OK" goto :v_redisx
if "!REDIS_STATE!"=="EXTERNAL" goto :v_done
call :err "No Redis 5+ compatible server is running. Install Memurai Developer (winget install Memurai.MemuraiDeveloper) or run Redis 7 with Docker, then run installer.bat again."
set "BLOCKED=1"
:v_redisx
:v_done
if "!BLOCKED!"=="1" goto :abort

rem ------------------------------------------------------------- project
call :step "Step 3/5 - Installing project dependencies"
call :install_npm_deps

call :step "Step 4/5 - Preparing the database"
call :setup_database

call :say ""
call :say "[..] Downloading caption fonts (npm run fonts)..."
call npm run fonts >>"%LOG%" 2>&1
if errorlevel 1 call :warn "Font download failed. Captions fall back to a system font until 'npm run fonts' succeeds."
if errorlevel 1 goto :fonts_done
call :ok "Caption fonts are ready"
:fonts_done

call :say "[..] Creating or updating database tables (npm run db:push)..."
call npm run db:push >>"%LOG%" 2>&1
if errorlevel 1 goto :dbpush_failed
call :ok "Database tables are ready"

rem ------------------------------------------------------------- run
call :step "Step 5/5 - Starting the application"
if "%FLAG_NO_RUN%"=="1" goto :no_run
call :launch
goto :summary

:no_run
call :ok "Installation finished. The app was not started because --no-run was given."
call :say "[INFO] Start it later with:  npm run worker   and   npm run dev"
goto :summary

:dbpush_failed
call :err "npm run db:push failed. See the last lines of installer.log:"
call :show_log_tail
goto :abort

rem ============================================================================
rem  Summary / exit
rem ============================================================================
:summary
set "APP_URL=http://localhost:3000"
if defined WEB_PORT if not "!WEB_PORT!"=="3000" set "APP_URL=http://localhost:!WEB_PORT!"
call :say ""
call :say "=============================================================="
call :say " Setup complete"
call :say "=============================================================="
call :say " Project folder : %ROOT%"
call :say " App URL        : !APP_URL!"
call :say " Health check   : !APP_URL!/api/health"
call :say " Capabilities   : !APP_URL!/api/capabilities"
call :say " Installer log  : %LOG%"
call :say ""
call :say " To stop the app, close the two 'AI Video Platform' windows."
call :say " To start it again later, open two terminals in the project folder:"
call :say "   Terminal 1:  npm run worker"
call :say "   Terminal 2:  npm run dev"
call :say " Then open !APP_URL!   (use  npm run dev -- -p 3001  if port 3000 is busy)"
call :say ""
if exist "%TMPD%" rd /s /q "%TMPD%" >nul 2>&1
if "%FLAG_YES%"=="1" exit /b 0
call :say "Press any key to close this window."
pause >nul
exit /b 0

:abort
call :say ""
call :say "=============================================================="
call :say " Setup could not finish"
call :say "=============================================================="
call :say " Read the messages above, fix the reported item and run installer.bat again."
call :say " Log file: %LOG%"
call :say " The manual method is described in installation-guide.md."
call :say ""
if exist "%TMPD%" rd /s /q "%TMPD%" >nul 2>&1
if "%FLAG_YES%"=="1" exit /b 1
call :say "Press any key to close this window."
pause >nul
exit /b 1

rem ============================================================================
rem  Output helpers
rem ============================================================================
:say
set "MSG=%~1"
setlocal EnableDelayedExpansion
echo(!MSG!
>>"%LOG%" echo(!MSG!
endlocal
exit /b 0

:ok
call :say "[ OK ] %~1"
exit /b 0

:warn
call :say "[WARN] %~1"
exit /b 0

:err
call :say "[FAIL] %~1"
exit /b 0

:step
call :say ""
call :say "--------------------------------------------------------------"
call :say " %~1"
call :say "--------------------------------------------------------------"
exit /b 0

:banner
call :say "=============================================================="
call :say "  AI Video Repurposing Platform - Windows Installer"
call :say "=============================================================="
exit /b 0

:confirm
if "%FLAG_YES%"=="1" goto :confirm_yes
set "ANS="
set /p "ANS=%~1 [Y/n]: "
if not defined ANS exit /b 0
if /i "!ANS:~0,1!"=="n" exit /b 1
exit /b 0
:confirm_yes
call :say "[INFO] %~1 : Yes"
exit /b 0

rem Shows the last lines of the log after a failed command.
:show_log_tail
powershell -NoProfile -Command "Get-Content -LiteralPath (Join-Path (Get-Location) 'installer.log') -Tail 14 | ForEach-Object { Write-Host ('   ' + $_) }"
exit /b 0

rem ============================================================================
rem  PATH / environment helpers
rem ============================================================================
:refresh_path
for /f "usebackq delims=" %%p in (`powershell -NoProfile -Command "$m=[Environment]::GetEnvironmentVariable('Path','Machine'); $u=[Environment]::GetEnvironmentVariable('Path','User'); Write-Output (($m + ';' + $u).Trim(';'))"`) do set "PATH=%%p"
call :prepend_path "%ProgramFiles%\nodejs"
call :prepend_path "%LOCALAPPDATA%\Microsoft\WinGet\Links"
call :prepend_path "%ProgramFiles%\Redis"
call :prepend_path "%ProgramFiles%\Memurai"
call :prepend_path "%LOCALAPPDATA%\Programs\yt-dlp"
call :prepend_path "%LOCALAPPDATA%\Programs\ffmpeg"
exit /b 0

:prepend_path
if not exist "%~1" exit /b 0
set "PATH=%~1;!PATH!"
exit /b 0

:load_env
set "ENV_DATABASE_URL="
set "ENV_REDIS_URL="
if not exist "%ENV_FILE%" exit /b 0
for /f "usebackq eol=# tokens=1,* delims==" %%a in ("%ENV_FILE%") do (
  if /i "%%~a"=="DATABASE_URL" set "ENV_DATABASE_URL=%%~b"
  if /i "%%~a"=="REDIS_URL" set "ENV_REDIS_URL=%%~b"
)
exit /b 0

rem Write or replace one KEY=value line in .env. Caller sets ENVK and ENVV.
:set_env
powershell -NoProfile -Command "$f = Join-Path (Get-Location) '.env'; $k = $env:ENVK; $v = $env:ENVV; $lines = New-Object System.Collections.Generic.List[string]; if(Test-Path -LiteralPath $f){ foreach($l in [System.IO.File]::ReadAllLines($f)){ $lines.Add($l) } }; $found = $false; for($i=0; $i -lt $lines.Count; $i++){ if($lines[$i] -match ('^' + [regex]::Escape($k) + '=')){ $lines[$i] = $k + '=' + $v; $found = $true } }; if(-not $found){ $lines.Add($k + '=' + $v) }; [System.IO.File]::WriteAllLines($f, $lines)"
exit /b 0

:parse_redis_url
set "REDIS_HOST=127.0.0.1"
set "REDIS_PORT=6379"
if not defined ENV_REDIS_URL exit /b 0
for /f "usebackq tokens=1,2 delims=|" %%h in (`powershell -NoProfile -Command "try { $u=[uri]'%ENV_REDIS_URL%'; $h=$u.Host; if(-not $h){$h='127.0.0.1'}; $p=$u.Port; if($p -lt 0){$p=6379}; Write-Output ($h+'|'+$p) } catch { Write-Output '127.0.0.1|6379' }"`) do (
  set "REDIS_HOST=%%h"
  set "REDIS_PORT=%%i"
)
exit /b 0

:parse_pg_url
set "PG_HOST=127.0.0.1"
set "PG_PORT=5432"
if not defined ENV_DATABASE_URL exit /b 0
for /f "usebackq tokens=1,2 delims=|" %%h in (`powershell -NoProfile -Command "try { $u=[uri]'%ENV_DATABASE_URL%'; $h=$u.Host; if(-not $h){$h='127.0.0.1'}; $p=$u.Port; if($p -lt 0){$p=5432}; Write-Output ($h+'|'+$p) } catch { Write-Output '127.0.0.1|5432' }"`) do (
  set "PG_HOST=%%h"
  set "PG_PORT=%%i"
)
exit /b 0

:find_service
set "%~2="
for /f "usebackq delims=" %%s in (`powershell -NoProfile -Command "Get-Service -Name '%~1*' -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Name"`) do set "%~2=%%s"
exit /b 0

:wait_port
set /a WP_LEFT=%~2
:wait_port_loop
netstat -an -p tcp 2>nul | findstr /r /c:":%~1 .*LISTENING" >nul
if not errorlevel 1 exit /b 0
if !WP_LEFT! LEQ 0 exit /b 1
set /a WP_LEFT-=1
ping -n 2 127.0.0.1 >nul 2>&1
goto :wait_port_loop

:pick_free_port
set "PICK_PORT=%~1"
:pick_free_loop
netstat -an -p tcp 2>nul | findstr /r /c:":!PICK_PORT! .*LISTENING" >nul
if errorlevel 1 exit /b 0
set /a PICK_PORT+=1
if !PICK_PORT! GTR 6500 exit /b 1
goto :pick_free_loop

rem ============================================================================
rem  Scanning
rem ============================================================================
:scan_all
call :refresh_path
call :scan_node
call :scan_npm
call :scan_ffmpeg
call :scan_postgres
call :scan_redis
call :scan_ytdlp
exit /b 0

:scan_node
set "NODE_STATE=MISSING"
set "NODE_VER="
set "NODE_MAJOR=0"
for /f "tokens=*" %%v in ('node -v 2^>nul') do if not defined NODE_VER set "NODE_VER=%%v"
if defined NODE_VER goto :scan_node_eval
if not exist "%ProgramFiles%\nodejs\node.exe" exit /b 0
for /f "tokens=*" %%v in ('"%ProgramFiles%\nodejs\node.exe" -v 2^>nul') do if not defined NODE_VER set "NODE_VER=%%v"
call :prepend_path "%ProgramFiles%\nodejs"
:scan_node_eval
if not defined NODE_VER exit /b 0
set "NV=!NODE_VER:v=!"
for /f "tokens=1 delims=." %%a in ("!NV!") do set "NODE_MAJOR=%%a"
if !NODE_MAJOR! GEQ 22 (set "NODE_STATE=OK") else (set "NODE_STATE=OLD")
exit /b 0

:scan_npm
set "NPM_VER="
call :prepend_path "%ProgramFiles%\nodejs"
for /f "tokens=*" %%v in ('npm -v 2^>nul') do if not defined NPM_VER set "NPM_VER=%%v"
exit /b 0

:scan_ffmpeg
set "FFMPEG_STATE=MISSING"
set "FFPROBE_STATE=MISSING"
set "FFMPEG_VER="
set "FFPROBE_VER="
call :prepend_path "%LOCALAPPDATA%\Microsoft\WinGet\Links"
for /d %%d in ("%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg*") do (
  for /d %%e in ("%%~fd\ffmpeg-*") do (
    if exist "%%~fe\bin\ffmpeg.exe" set "PATH=%%~fe\bin;!PATH!"
  )
)
for /f "tokens=3 delims=- " %%v in ('ffmpeg -version 2^>nul') do if not defined FFMPEG_VER set "FFMPEG_VER=%%v"
if not defined FFMPEG_VER exit /b 0
for /f "tokens=3 delims=- " %%v in ('ffprobe -version 2^>nul') do if not defined FFPROBE_VER set "FFPROBE_VER=%%v"
ffmpeg -hide_banner -filters 2>nul | findstr /i /c:"libass" >nul
if errorlevel 1 (set "FFMPEG_STATE=NO_LIBASS") else (set "FFMPEG_STATE=OK")
if defined FFPROBE_VER set "FFPROBE_STATE=OK"
exit /b 0

:scan_postgres
set "PG_STATE=MISSING"
set "PG_SVC="
if /i "!PG_HOST!"=="127.0.0.1" goto :scan_pg_local
if /i "!PG_HOST!"=="localhost" goto :scan_pg_local
if "!PG_HOST!"=="::1" goto :scan_pg_local
if "!PG_HOST!"=="[::1]" goto :scan_pg_local
if defined ENV_DATABASE_URL (set "PG_STATE=EXTERNAL" & exit /b 0)
:scan_pg_local
netstat -an -p tcp 2>nul | findstr /r /c:":!PG_PORT! .*LISTENING" >nul
if not errorlevel 1 (set "PG_STATE=OK" & exit /b 0)
call :find_service "postgresql" PG_SVC
if defined PG_SVC set "PG_STATE=STOPPED"
exit /b 0

:scan_redis
set "REDIS_STATE=MISSING"
set "REDIS_VER="
call :locate_redis_cli
if not defined ENV_REDIS_URL goto :scan_redis_local
if /i "!REDIS_HOST!"=="127.0.0.1" goto :scan_redis_local
if /i "!REDIS_HOST!"=="localhost" goto :scan_redis_local
if "!REDIS_HOST!"=="::1" goto :scan_redis_local
set "REDIS_STATE=EXTERNAL"
exit /b 0
:scan_redis_local
call :redis_version
if not defined REDIS_VER goto :scan_redis_port
set "REDIS_MAJOR=0"
for /f "tokens=1 delims=." %%a in ("!REDIS_VER!") do set "REDIS_MAJOR=%%a"
if !REDIS_MAJOR! GEQ 5 (set "REDIS_STATE=OK") else (set "REDIS_STATE=OLD")
exit /b 0
:scan_redis_port
netstat -an -p tcp 2>nul | findstr /r /c:":!REDIS_PORT! .*LISTENING" >nul
if not errorlevel 1 (set "REDIS_STATE=OK" & exit /b 0)
set "REDIS_SVC="
call :find_service "Memurai" REDIS_SVC
if not defined REDIS_SVC call :find_service "Redis" REDIS_SVC
if defined REDIS_SVC set "REDIS_STATE=STOPPED"
exit /b 0

:locate_redis_cli
if defined REDIS_CLI exit /b 0
for /f "delims=" %%i in ('where memurai-cli 2^>nul') do if not defined REDIS_CLI set "REDIS_CLI=%%i"
if not defined REDIS_CLI if exist "%ProgramFiles%\Memurai\memurai-cli.exe" set "REDIS_CLI=%ProgramFiles%\Memurai\memurai-cli.exe"
if not defined REDIS_CLI for /f "delims=" %%i in ('where redis-cli 2^>nul') do if not defined REDIS_CLI set "REDIS_CLI=%%i"
if not defined REDIS_CLI if exist "%ProgramFiles%\Redis\redis-cli.exe" set "REDIS_CLI=%ProgramFiles%\Redis\redis-cli.exe"
exit /b 0

:redis_version
set "REDIS_VER="
if not defined REDIS_CLI exit /b 0
"%REDIS_CLI%" -h !REDIS_HOST! -p !REDIS_PORT! info server 2>nul | findstr /b /c:"redis_version:" > "%TMPD%\redis_info.txt"
set "REDIS_LINE="
if exist "%TMPD%\redis_info.txt" set /p REDIS_LINE=<"%TMPD%\redis_info.txt"
if not defined REDIS_LINE exit /b 0
for /f "tokens=2 delims=:" %%v in ("!REDIS_LINE!") do set "REDIS_VER=%%v"
exit /b 0

:scan_ytdlp
set "YTDLP_STATE=MISSING"
set "YT_FOUND="
call :prepend_path "%LOCALAPPDATA%\Microsoft\WinGet\Links"
call :prepend_path "%LOCALAPPDATA%\Programs\yt-dlp"
for /f "delims=" %%i in ('where yt-dlp 2^>nul') do if not defined YT_FOUND set "YT_FOUND=%%i"
if defined YT_FOUND set "YTDLP_STATE=OK"
if exist "%LOCALAPPDATA%\Programs\yt-dlp\yt-dlp.exe" set "YTDLP_STATE=OK"
exit /b 0

:print_scan
call :say ""
call :say " Package scan"
call :say " --------------------------------------------------------------"
call :say "  Node.js 22+    : !NODE_STATE!  !NODE_VER!"
call :say "  npm            : !NPM_VER!"
call :say "  FFmpeg         : !FFMPEG_STATE!  !FFMPEG_VER!"
call :say "  FFprobe        : !FFPROBE_STATE!"
call :say "  PostgreSQL     : !PG_STATE!  host !PG_HOST! port !PG_PORT!"
call :say "  Redis 5+       : !REDIS_STATE!  !REDIS_VER!  host !REDIS_HOST! port !REDIS_PORT!"
call :say "  yt-dlp         : !YTDLP_STATE!  optional"
if defined WINGET (call :say "  winget         : available") else (call :say "  winget         : not found")
call :say " --------------------------------------------------------------"
exit /b 0

rem ============================================================================
rem  Package installation
rem ============================================================================
:winget_install
set "PKG_ID=%~1"
set "PKG_NAME=%~2"
call :say "[..] Installing %PKG_NAME% with winget (%PKG_ID%) - this can take a few minutes..."
winget install --id %PKG_ID% -e --source winget --silent --accept-package-agreements --accept-source-agreements --disable-interactivity >>"%LOG%" 2>&1
if not errorlevel 1 goto :winget_done
call :say "[..] Silent winget install did not succeed, retrying with the standard installer UI..."
winget install --id %PKG_ID% -e --source winget --accept-package-agreements --accept-source-agreements >>"%LOG%" 2>&1
if errorlevel 1 call :say "[INFO] winget returned an error for %PKG_NAME%. See installer.log for details."
:winget_done
exit /b 0

:install_node
if "!NODE_STATE!"=="OK" goto :install_node_done
call :say ""
if "!NODE_STATE!"=="OLD" call :say "[..] Node.js !NODE_VER! is older than 22 - installing the current LTS..."
if not "!NODE_STATE!"=="OLD" call :say "[..] Node.js 22+ was not found - installing it now."
if not defined WINGET goto :install_node_direct
call :winget_install "OpenJS.NodeJS.LTS" "Node.js LTS"
goto :install_node_rescan
:install_node_direct
call :say "[..] winget is not available - downloading the Node.js LTS installer directly..."
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; try { $idx = Invoke-RestMethod -Uri 'https://nodejs.org/dist/index.json' -TimeoutSec 60; $lts = $idx | Where-Object { $_.lts -ne $false } | Select-Object -First 1; $ver = $lts.version; $url = 'https://nodejs.org/dist/' + $ver + '/node-' + $ver + '-x64.msi'; $out = Join-Path $env:TEMP 'node-lts-x64.msi'; Write-Host ('Downloading Node.js ' + $ver); Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $out -TimeoutSec 900; exit 0 } catch { Write-Host ('Download failed: ' + $_.Exception.Message); exit 1 }"
if errorlevel 1 goto :install_node_rescan
msiexec.exe /i "%TEMP%\node-lts-x64.msi" /qn /norestart >>"%LOG%" 2>&1
:install_node_rescan
call :refresh_path
call :scan_node
call :scan_npm
if not "!NODE_STATE!"=="OK" goto :install_node_done
call :ok "Node.js !NODE_VER! installed"
:install_node_done
exit /b 0

:install_ffmpeg
if "!FFMPEG_STATE!"=="OK" goto :install_ffmpeg_done
call :say ""
if "!FFMPEG_STATE!"=="NO_LIBASS" call :warn "FFmpeg was found but it lacks libass (needed to burn captions). Installing a full build..."
if not "!FFMPEG_STATE!"=="NO_LIBASS" call :say "[..] FFmpeg was not found - installing FFmpeg (full build with libass)."
if not defined WINGET goto :install_ffmpeg_direct
call :winget_install "Gyan.FFmpeg" "FFmpeg"
call :refresh_path
call :scan_ffmpeg
if "!FFMPEG_STATE!"=="OK" goto :install_ffmpeg_ok
:install_ffmpeg_direct
call :say "[..] Downloading FFmpeg directly from the Gyan.dev full build..."
del /q "%TEMP%\ffmpeg_bin.txt" >nul 2>&1
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; try { $zip = Join-Path $env:TEMP 'ffmpeg-full.zip'; $dst = Join-Path $env:LOCALAPPDATA 'Programs\ffmpeg'; Write-Host 'Downloading FFmpeg (about 150 MB)...'; Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/GyanD/codexffmpeg/releases/download/9.1/ffmpeg-9.1-full_build.zip' -OutFile $zip -TimeoutSec 1800; if(Test-Path $dst){ Remove-Item -Recurse -Force $dst }; New-Item -ItemType Directory -Force -Path $dst | Out-Null; Expand-Archive -Path $zip -DestinationPath $dst -Force; $bin = Get-ChildItem -Path $dst -Recurse -Filter 'ffmpeg.exe' | Select-Object -First 1 | ForEach-Object { $_.DirectoryName }; if(-not $bin){ throw 'ffmpeg.exe not found after extraction' }; $p = [Environment]::GetEnvironmentVariable('Path','User'); if(-not $p){ $p = '' }; if($p -notlike ('*' + $bin + '*')){ [Environment]::SetEnvironmentVariable('Path', (($p.TrimEnd(';') + ';' + $bin).TrimStart(';')), 'User') }; Set-Content -Path (Join-Path $env:TEMP 'ffmpeg_bin.txt') -Value $bin -Encoding ASCII; exit 0 } catch { Write-Host ('FFmpeg download failed: ' + $_.Exception.Message); exit 1 }"
set "FF_BIN="
if exist "%TEMP%\ffmpeg_bin.txt" set /p FF_BIN=<"%TEMP%\ffmpeg_bin.txt"
if defined FF_BIN set "PATH=!FF_BIN!;!PATH!"
call :scan_ffmpeg
if not "!FFMPEG_STATE!"=="OK" goto :install_ffmpeg_done
rem Pin the freshly downloaded binaries in .env so another (older) ffmpeg on PATH cannot shadow them.
if not defined FF_BIN goto :install_ffmpeg_ok
set "ENVK=FFMPEG_PATH"
set "ENVV=!FF_BIN!\ffmpeg.exe"
call :set_env
set "ENVK=FFPROBE_PATH"
set "ENVV=!FF_BIN!\ffprobe.exe"
call :set_env
:install_ffmpeg_ok
call :ok "FFmpeg !FFMPEG_VER! is ready"
:install_ffmpeg_done
exit /b 0

:start_pg_service
for /f "usebackq delims=" %%s in (`powershell -NoProfile -Command "Get-Service -Name 'postgresql*' -ErrorAction SilentlyContinue | Where-Object { $_.Status -ne 'Running' } | ForEach-Object { try { Start-Service -Name $_.Name -ErrorAction Stop; Write-Output ('Started PostgreSQL service ' + $_.Name) } catch {} }"`) do call :say "[..] %%s"
exit /b 0

:install_postgres
if not "!PG_STATE!"=="STOPPED" goto :pg_check_missing
call :say ""
call :say "[..] PostgreSQL is installed but not running - starting its service..."
call :start_pg_service
call :wait_port !PG_PORT! 30
call :scan_postgres
:pg_check_missing
if "!PG_STATE!"=="OK" goto :install_pg_done
if "!PG_STATE!"=="EXTERNAL" goto :install_pg_done
call :say ""
call :say "[..] PostgreSQL was not found - installing PostgreSQL 16..."
if not defined WINGET goto :install_pg_done
rem Unattended install with the project's default local credentials (postgres / postgres).
winget install --id PostgreSQL.PostgreSQL.16 -e --source winget --accept-package-agreements --accept-source-agreements --disable-interactivity --override "--mode unattended --unattendedmodeui none --superpassword postgres --serverport !PG_PORT!" >>"%LOG%" 2>&1
if errorlevel 1 call :winget_install "PostgreSQL.PostgreSQL.16" "PostgreSQL 16"
call :wait_port !PG_PORT! 20
call :start_pg_service
call :wait_port !PG_PORT! 45
call :refresh_path
call :scan_postgres
if "!PG_STATE!"=="OK" call :ok "PostgreSQL is running on port !PG_PORT!"
:install_pg_done
exit /b 0

:start_redis_service
for /f "usebackq delims=" %%s in (`powershell -NoProfile -Command "foreach($n in @('Memurai*','Redis')){ Get-Service -Name $n -ErrorAction SilentlyContinue | Where-Object { $_.Status -ne 'Running' } | ForEach-Object { try { Start-Service -Name $_.Name -ErrorAction Stop; Write-Output ('Started service ' + $_.Name) } catch {} } }"`) do call :say "[..] %%s"
exit /b 0

:install_redis
if "!REDIS_STATE!"=="OK" goto :install_redis_done
if "!REDIS_STATE!"=="EXTERNAL" goto :install_redis_done
if not "!REDIS_STATE!"=="STOPPED" goto :redis_choose_port
call :say ""
call :say "[..] Redis was found but is not running - starting its service..."
call :start_redis_service
call :wait_port !REDIS_PORT! 20
call :scan_redis
if "!REDIS_STATE!"=="OK" goto :install_redis_done
:redis_choose_port
set "ORIG_REDIS_PORT=!REDIS_PORT!"
if "!REDIS_STATE!"=="OLD" call :redis_old_notice
rem Pick the port Memurai will listen on.
netstat -an -p tcp 2>nul | findstr /r /c:":!ORIG_REDIS_PORT! .*LISTENING" >nul
if errorlevel 1 goto :redis_port_orig_free
call :pick_free_port 6380
call :say "[..] Port !ORIG_REDIS_PORT! is in use - Memurai will be installed on port !PICK_PORT! instead."
set "REDIS_TARGET_PORT=!PICK_PORT!"
goto :redis_have_port
:redis_port_orig_free
set "REDIS_TARGET_PORT=!ORIG_REDIS_PORT!"
:redis_have_port
call :say ""
call :say "[..] Installing Memurai Developer (Redis 5+ compatible) on port !REDIS_TARGET_PORT!..."
call :install_memurai !REDIS_TARGET_PORT!
call :refresh_path
call :start_redis_service
call :wait_port !REDIS_TARGET_PORT! 45
if "!REDIS_TARGET_PORT!"=="!ORIG_REDIS_PORT!" goto :redis_rescan
set "REDIS_PORT=!REDIS_TARGET_PORT!"
set "REDIS_HOST=127.0.0.1"
set "ENV_REDIS_URL=redis://127.0.0.1:!REDIS_TARGET_PORT!"
set "ENVK=REDIS_URL"
set "ENVV=!ENV_REDIS_URL!"
call :set_env
set "REDIS_CLI="
:redis_rescan
call :scan_redis
if not "!REDIS_STATE!"=="OK" goto :install_redis_done
call :ok "Redis server is ready on port !REDIS_PORT!"
:install_redis_done
exit /b 0

:redis_old_notice
call :warn "Redis !REDIS_VER! is running on port !REDIS_PORT!, but the job queue (BullMQ) needs Redis 5.0 or newer."
call :say "[INFO] The old Redis will be left untouched. Memurai Developer (Redis 7 compatible) will be installed on a separate port and REDIS_URL in .env will point to it."
exit /b 0

:install_memurai
set "MEM_PORT=%~1"
set "MEMURAI_EXE=%ProgramFiles%\Memurai\memurai.exe"
set "MEMURAI_MSI=%TEMP%\memurai-dev.msi"
if not defined WINGET goto :memurai_direct
if not "!MEM_PORT!"=="6379" goto :memurai_direct
call :winget_install "Memurai.MemuraiDeveloper" "Memurai Developer"
call :start_redis_service
call :wait_port 6379 25
if exist "!MEMURAI_EXE!" goto :memurai_check
:memurai_direct
call :say "[..] Downloading the Memurai Developer installer (port !MEM_PORT!)..."
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; try { Invoke-WebRequest -UseBasicParsing -Uri 'https://dist.memurai.com/releases/Memurai-Developer/4.1.2/Memurai-Developer-v4.1.2.msi' -OutFile (Join-Path $env:TEMP 'memurai-dev.msi') -TimeoutSec 600; exit 0 } catch { Write-Host ('Download failed: ' + $_.Exception.Message); exit 1 }"
if errorlevel 1 exit /b 0
msiexec.exe /i "!MEMURAI_MSI!" /qn /norestart PORT=!MEM_PORT! ADD_FIREWALL_RULE=0 ADD_INSTALLFOLDER_TO_PATH=1 >>"%LOG%" 2>&1
call :wait_port !MEM_PORT! 45
:memurai_check
if exist "!MEMURAI_EXE!" call :ok "Memurai Developer is installed"
exit /b 0

:install_ytdlp
if "%FLAG_SKIP_OPTIONAL%"=="1" goto :install_ytdlp_done
if "!YTDLP_STATE!"=="OK" goto :install_ytdlp_done
call :say ""
call :say "[..] yt-dlp was not found - installing it (optional: lets pasted links be downloaded)."
if not defined WINGET goto :install_ytdlp_direct
call :winget_install "yt-dlp.yt-dlp" "yt-dlp"
call :refresh_path
call :scan_ytdlp
if "!YTDLP_STATE!"=="OK" goto :install_ytdlp_ok
:install_ytdlp_direct
call :say "[..] Downloading yt-dlp.exe directly from GitHub..."
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; try { $dir = Join-Path $env:LOCALAPPDATA 'Programs\yt-dlp'; New-Item -ItemType Directory -Force -Path $dir | Out-Null; $exe = Join-Path $dir 'yt-dlp.exe'; Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe' -OutFile $exe -TimeoutSec 900; $p = [Environment]::GetEnvironmentVariable('Path','User'); if(-not $p){ $p = '' }; if($p -notlike ('*' + $dir + '*')){ [Environment]::SetEnvironmentVariable('Path', (($p.TrimEnd(';') + ';' + $dir).TrimStart(';')), 'User') }; exit 0 } catch { Write-Host ('yt-dlp download failed: ' + $_.Exception.Message); exit 1 }"
call :prepend_path "%LOCALAPPDATA%\Programs\yt-dlp"
call :scan_ytdlp
if not "!YTDLP_STATE!"=="OK" goto :install_ytdlp_done
:install_ytdlp_ok
call :ok "yt-dlp is ready"
:install_ytdlp_done
exit /b 0

rem ============================================================================
rem  Project setup
rem ============================================================================
:install_npm_deps
if exist "%ROOT%\node_modules\.package-lock.json" goto :npm_deps_present
call :say "[..] Installing npm dependencies (npm ci) - this can take a few minutes..."
call npm ci --no-audit --no-fund >>"%LOG%" 2>&1
if exist "%ROOT%\node_modules\.package-lock.json" goto :npm_deps_ok
call :warn "npm ci failed - retrying with npm install..."
call npm install --no-audit --no-fund >>"%LOG%" 2>&1
if exist "%ROOT%\node_modules\.package-lock.json" goto :npm_deps_ok
call :err "npm dependencies could not be installed. Check your internet connection and see the log below."
call :show_log_tail
goto :abort
:npm_deps_present
call :ok "npm dependencies are already installed"
exit /b 0
:npm_deps_ok
call :ok "npm dependencies installed"
exit /b 0

rem Connects with the DATABASE_URL in DB_URL, creates the database when it is
rem missing and checks that the target database is reachable.
:db_ensure
rem 1) try the target database. 2) only when it does not exist (3D000), connect to
rem    the maintenance database "postgres" and create it. 3) report any other error.
node -e "const {Client}=require('pg');let u;try{u=new URL(process.argv[1])}catch(e){console.error('DATABASE_URL is not a valid postgresql:// URL');process.exit(2)}const db=decodeURIComponent(u.pathname.replace(/^\/+/,''))||'postgres';const probe=(url)=>new Promise((res)=>{const c=new Client({connectionString:url,connectionTimeoutMillis:8000});c.connect().then(()=>{c.end().then(()=>res({ok:true})).catch(()=>res({ok:true}))}).catch((e)=>{c.end().catch(()=>{});res({ok:false,code:e.code,message:e.message})})});(async()=>{const direct=await probe(u.toString());if(direct.ok){console.log('Database '+db+' is ready');return 0}if(direct.code==='3D000'){if(/^[A-Za-z_][A-Za-z0-9_]*$/.test(db)===false){console.error('Invalid database name in DATABASE_URL: '+db);return 2}const admin=new URL(u.toString());admin.pathname='/postgres';const a=await probe(admin.toString());if(a.ok===false){console.error('Database '+db+' does not exist and could not be created: '+a.message);return 2}const c=new Client({connectionString:admin.toString()});await c.connect();try{await c.query('create database '+db)}finally{await c.end()}console.log('Created database '+db);return 0}console.error('Could not connect to PostgreSQL: '+direct.message);return 2})().then((code)=>process.exit(code)).catch((e)=>{console.error('Database check failed: '+e.message);process.exit(1)})" "!DB_URL!"
exit /b !errorlevel!

:setup_database
if defined ENV_DATABASE_URL (set "DB_URL=!ENV_DATABASE_URL!") else (set "DB_URL=postgresql://postgres:postgres@!PG_HOST!:!PG_PORT!/app_db")
call :db_ensure
if not errorlevel 1 goto :db_ok
call :say ""
call :warn "Could not prepare the database with the current DATABASE_URL."
call :say "[INFO] Enter the password of the PostgreSQL user 'postgres', or paste a full DATABASE_URL starting with postgresql://"
:db_prompt
set "PGPW="
set /p "PGPW=PostgreSQL password or URL: "
if not defined PGPW goto :db_prompt
if /i "!PGPW:~0,13!"=="postgresql://" goto :db_pasted
if /i "!PGPW:~0,11!"=="postgres://" goto :db_line_prefix
goto :db_make_url
:db_line_prefix
set "DB_URL=!PGPW!"
goto :db_retry
:db_pasted
set "DB_URL=!PGPW!"
goto :db_retry
:db_make_url
set "PG_RAW=!PGPW!"
set "PGPW_ENC="
for /f "usebackq delims=" %%e in (`powershell -NoProfile -Command "[uri]::EscapeDataString($env:PG_RAW)"`) do set "PGPW_ENC=%%e"
set "DB_URL=postgresql://postgres:!PGPW_ENC!@!PG_HOST!:!PG_PORT!/app_db"
:db_retry
call :db_ensure
if not errorlevel 1 goto :db_ok
call :warn "Still could not connect to PostgreSQL. Check that the service is running and the password or URL is correct."
call :confirm "Try entering the password or URL again?"
if errorlevel 1 goto :abort
goto :db_prompt
:db_ok
call :ok "Database is ready"
set "ENV_DATABASE_URL=!DB_URL!"
set "ENVK=DATABASE_URL"
set "ENVV=!DB_URL!"
call :set_env
if not defined ENV_REDIS_URL set "ENV_REDIS_URL=redis://127.0.0.1:!REDIS_PORT!"
set "DATABASE_URL=!DB_URL!"
set "REDIS_URL=!ENV_REDIS_URL!"
exit /b 0

rem ============================================================================
rem  Launch
rem ============================================================================
:launch
set "WEB_PORT=3000"
netstat -an -p tcp 2>nul | findstr /r /c:":3000 .*LISTENING" >nul
if errorlevel 1 goto :launch_start
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:3000/api/health' -TimeoutSec 3; if($r.StatusCode -eq 200){ exit 0 } else { exit 1 } } catch { exit 1 }"
if errorlevel 1 goto :launch_pick_port
call :ok "The app is already running at http://localhost:3000"
start "" "http://localhost:3000"
goto :launch_done
:launch_pick_port
call :warn "Port 3000 is used by another program - the web app will be started on another port instead."
call :pick_free_port 3001
set "WEB_PORT=!PICK_PORT!"
:launch_start
call :say "[..] Opening the worker window..."
start "AI Video Platform - Worker" /D "%ROOT%" cmd /k npm run worker
powershell -NoProfile -Command "Start-Sleep -Milliseconds 800" >nul 2>&1
call :say "[..] Opening the web app window..."
if "!WEB_PORT!"=="3000" start "AI Video Platform - Web" /D "%ROOT%" cmd /k npm run dev
if not "!WEB_PORT!"=="3000" start "AI Video Platform - Web" /D "%ROOT%" cmd /k "npm run dev -- -p !WEB_PORT!"
call :say "[..] Waiting for the web app to answer on http://localhost:!WEB_PORT! - the first start can take a minute or two..."
powershell -NoProfile -Command "for($i=0; $i -lt 90; $i++){ try { $r = Invoke-WebRequest -UseBasicParsing -Uri ('http://127.0.0.1:' + $env:WEB_PORT + '/api/health') -TimeoutSec 2; if($r.StatusCode -eq 200){ exit 0 } } catch {}; Start-Sleep -Seconds 2 }; exit 1"
if errorlevel 1 goto :launch_timeout
call :ok "Web app is up at http://localhost:!WEB_PORT!"
powershell -NoProfile -Command "Start-Sleep -Seconds 3; try { $c = Invoke-RestMethod -Uri ('http://127.0.0.1:' + $env:WEB_PORT + '/api/capabilities') -TimeoutSec 10; Write-Output ('ffmpeg=' + $c.ffmpeg + ' redis=' + $c.redis + ' renderWorkers=' + $c.renderWorkers + ' whisper=' + $c.whisper + ' llm=' + $c.llm + ' ytdlp=' + $c.ytdlp) } catch { Write-Output 'capabilities check failed' }" > "%TMPD%\caps.txt"
set "CAPS="
if exist "%TMPD%\caps.txt" set /p CAPS=<"%TMPD%\caps.txt"
if defined CAPS call :say "[INFO] Capabilities: !CAPS!"
if "!CAPS!"=="" call :say "[INFO] Capabilities: (not answered yet - the worker window shows its status)"
start "" "http://localhost:!WEB_PORT!"
goto :launch_done
:launch_timeout
call :warn "The web app did not answer within 3 minutes. Look at the 'AI Video Platform - Web' window for the error."
:launch_done
exit /b 0
