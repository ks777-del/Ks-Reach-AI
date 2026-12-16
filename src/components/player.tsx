"use client";

/* eslint-disable @typescript-eslint/no-explicit-any */
import { Pause, Play } from "lucide-react";
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { cutRanges, type CaptionStyle, type ClipEdit, type ClipWord } from "@/lib/captions";
import { StageFrame } from "./stage";

export type PlayerHandle = { toggle(): void; play(): void; pause(): void; seek(t: number): void; getTime(): number };
type Driver = { play(): void; pause(): void; seek(t: number): void; getTime(): number; isPlaying(): boolean; mute(m: boolean): void };

export type PlayerProject = { kind: string; videoRef: string; thumbnail: string; id?: string; videoAspect?: number };
export type PlayerClip = { id: string; start: number; end: number; words: ClipWord[]; style: CaptionStyle; edit: ClipEdit };

let ytPromise: Promise<any> | null = null;
function loadYT(): Promise<any> {
  const w = window as any;
  if (w.YT?.Player) return Promise.resolve(w.YT);
  ytPromise ??= new Promise((res, rej) => {
    const prev = w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady = () => {
      prev?.();
      res(w.YT);
    };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.onerror = () => rej(new Error("yt blocked"));
    document.head.appendChild(s);
    setTimeout(() => rej(new Error("yt timeout")), 10000);
  });
  return ytPromise;
}

function YTMedia({ id, start, onDriver, onFail }: { id: string; start: number; onDriver: (d: Driver | null) => void; onFail: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const startRef = useRef(start);
  startRef.current = start;
  useEffect(() => {
    let player: any;
    let dead = false;
    loadYT()
      .then((YT) => {
        if (dead || !host.current) return;
        const el = document.createElement("div");
        host.current.appendChild(el);
        player = new YT.Player(el, {
          videoId: id,
          playerVars: { controls: 0, disablekb: 1, modestbranding: 1, rel: 0, playsinline: 1, iv_load_policy: 3, fs: 0, start: Math.floor(startRef.current) },
          events: {
            onReady: () => {
              if (dead) return;
              player.seekTo(startRef.current, true);
              onDriver({
                play: () => player.playVideo(),
                pause: () => player.pauseVideo(),
                seek: (t) => player.seekTo(t, true),
                getTime: () => player.getCurrentTime?.() ?? 0,
                isPlaying: () => [1, 3].includes(player.getPlayerState?.()),
                mute: (m) => (m ? player.mute() : player.unMute()),
              });
            },
            onError: () => onFail(),
          },
        });
      })
      .catch(() => !dead && onFail());
    return () => {
      dead = true;
      onDriver(null);
      try {
        player?.destroy();
      } catch {
        /* noop */
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  return (
    <div
      ref={host}
      className="absolute inset-0 [&_iframe]:pointer-events-none [&_iframe]:h-full [&_iframe]:w-full"
    />
  );
}

function FileMedia({ src, start, onDriver }: { src: string; start: number; onDriver: (d: Driver | null) => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    onDriver({
      play: () => void v.play().catch(() => {}),
      pause: () => v.pause(),
      seek: (t) => {
        v.currentTime = t;
      },
      getTime: () => v.currentTime,
      isPlaying: () => !v.paused && !v.ended,
      mute: (m) => {
        v.muted = m;
      },
    });
    return () => onDriver(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);
  return (
    <video
      ref={ref}
      src={src}
      playsInline
      preload="auto"
      className="absolute inset-0 h-full w-full object-contain"
      onLoadedMetadata={(e) => {
        e.currentTarget.currentTime = start;
      }}
    />
  );
}

function SimMedia({ thumbnail, start, onDriver }: { thumbnail: string; start: number; onDriver: (d: Driver | null) => void }) {
  useEffect(() => {
    let t = start;
    let playing = false;
    let last = 0;
    onDriver({
      play: () => {
        playing = true;
        last = performance.now();
      },
      pause: () => {
        t = sync();
        playing = false;
      },
      seek: (x) => {
        t = x;
        last = performance.now();
      },
      getTime: () => sync(),
      isPlaying: () => playing,
      mute: () => {},
    });
    function sync() {
      if (playing) {
        const n = performance.now();
        t += (n - last) / 1000;
        last = n;
      }
      return t;
    }
    return () => onDriver(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return thumbnail ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={thumbnail} alt="" className="absolute inset-0 h-full w-full object-cover" />
  ) : (
    <div className="absolute inset-0 bg-gradient-to-br from-tomato via-butter to-cobalt" />
  );
}

export function ClipPlayer({
  project,
  clip,
  onTime,
  onPlaying,
  handleRef,
  muted = false,
  className = "",
}: {
  project: PlayerProject;
  clip: PlayerClip;
  onTime?: (t: number) => void;
  onPlaying?: (p: boolean) => void;
  handleRef?: Ref<PlayerHandle>;
  muted?: boolean;
  className?: string;
}) {
  const driver = useRef<Driver | null>(null);
  const [t, setT] = useState(clip.start);
  const [playing, setPlaying] = useState(false);
  const [ytFailed, setYtFailed] = useState(false);
  const live = useRef({ start: clip.start, end: clip.end, cuts: cutRanges(clip.words, clip.end) });
  live.current = { start: clip.start, end: clip.end, cuts: cutRanges(clip.words, clip.end) };
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  const setDriver = useCallback((d: Driver | null) => {
    driver.current = d;
    d?.mute(mutedRef.current);
  }, []);

  useEffect(() => {
    driver.current?.mute(muted);
  }, [muted]);

  const play = useCallback(() => {
    const d = driver.current;
    if (!d) return;
    const { start, end } = live.current;
    const cur = d.getTime();
    if (cur >= end - 0.15 || cur < start - 0.3) d.seek(start);
    d.play();
    setPlaying(true);
    onPlaying?.(true);
  }, [onPlaying]);

  const pause = useCallback(() => {
    driver.current?.pause();
    setPlaying(false);
    onPlaying?.(false);
  }, [onPlaying]);

  const seek = useCallback(
    (x: number) => {
      driver.current?.seek(x);
      setT(x);
      onTime?.(x);
    },
    [onTime],
  );

  useImperativeHandle(
    handleRef,
    () => ({
      play,
      pause,
      seek,
      toggle: () => (driver.current?.isPlaying() ? pause() : play()),
      getTime: () => driver.current?.getTime() ?? live.current.start,
    }),
    [play, pause, seek],
  );

  // time loop: skips cuts, stops at clip end
  useEffect(() => {
    let raf = 0;
    let lastReported = -1;
    const tick = () => {
      const d = driver.current;
      if (d) {
        const { start, end, cuts } = live.current;
        let cur = d.getTime();
        if (d.isPlaying()) {
          const cut = cuts.find((c) => cur >= c.s && cur < c.e - 0.03);
          if (cut) {
            d.seek(cut.e);
            cur = cut.e;
          }
          if (cur >= end - 0.03) {
            d.pause();
            d.seek(start);
            cur = start;
            setPlaying(false);
            onPlaying?.(false);
          }
        }
        if (Math.abs(cur - lastReported) > 0.03) {
          lastReported = cur;
          setT(cur);
          onTime?.(cur);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [onTime, onPlaying]);

  const media =
    project.kind === "youtube" && !ytFailed ? (
      <YTMedia id={project.videoRef} start={clip.start} onDriver={setDriver} onFail={() => setYtFailed(true)} />
    ) : project.kind === "file" ? (
      <FileMedia src={project.videoRef} start={clip.start} onDriver={setDriver} />
    ) : (
      <SimMedia thumbnail={project.thumbnail} start={clip.start} onDriver={setDriver} />
    );

  return (
    <div className={`relative ${className}`}>
      <StageFrame
        edit={clip.edit}
        style={clip.style}
        words={clip.words}
        t={t}
        start={clip.start}
        end={clip.end}
        mediaAspect={project.videoAspect}
        media={media}
      />
      <button
        aria-label={playing ? "Pause" : "Play"}
        onClick={() => (playing ? pause() : play())}
        className="group absolute inset-0 z-40 grid place-items-center"
      >
        <span
          className={`grid h-16 w-16 place-items-center rounded-full border-2 border-ink bg-butter text-ink shadow-[3px_3px_0_#17130f] transition-all duration-300 group-hover:scale-110 ${
            playing ? "scale-75 opacity-0 group-hover:opacity-100" : "opacity-100"
          }`}
        >
          {playing ? <Pause size={26} fill="currentColor" /> : <Play size={26} fill="currentColor" className="translate-x-0.5" />}
        </span>
      </button>
      {(project.kind === "embed" || ytFailed) && (
        <div className="pointer-events-none absolute left-2 top-2 z-40 rounded-full border-2 border-ink bg-paper px-2 py-0.5 font-mono text-[10px] uppercase">
          Scripted preview
        </div>
      )}
    </div>
  );
}
