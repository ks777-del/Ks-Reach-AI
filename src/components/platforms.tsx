import type { SVGProps } from "react";

export type PlatformKey = "youtube" | "instagram" | "x" | "facebook" | "tiktok" | "linkedin";

export const PLATFORMS: Record<
  PlatformKey,
  { label: string; color: string; fg: string; limit: number; slots: { dow: number; h: number; m?: number }[]; tip: string }
> = {
  youtube: { label: "YouTube Shorts", color: "#FF2D2D", fg: "#fff", limit: 100, slots: [{ dow: 4, h: 15 }, { dow: 5, h: 16 }, { dow: 0, h: 11 }], tip: "Thu–Fri afternoons catch the after-school wave." },
  instagram: { label: "Instagram Reels", color: "#E1306C", fg: "#fff", limit: 2200, slots: [{ dow: 2, h: 11 }, { dow: 3, h: 12 }, { dow: 5, h: 14 }], tip: "Late-morning midweek is the reel sweet spot." },
  x: { label: "X (Twitter)", color: "#17130F", fg: "#fff", limit: 280, slots: [{ dow: 3, h: 9 }, { dow: 2, h: 12 }, { dow: 4, h: 9 }], tip: "Weekday mornings when feeds are most active." },
  facebook: { label: "Facebook Reels", color: "#1877F2", fg: "#fff", limit: 2200, slots: [{ dow: 3, h: 13 }, { dow: 4, h: 12 }, { dow: 6, h: 10 }], tip: "Lunch hours and weekend mornings." },
  tiktok: { label: "TikTok", color: "#17130F", fg: "#7CF5E3", limit: 2200, slots: [{ dow: 2, h: 19 }, { dow: 4, h: 20 }, { dow: 6, h: 18 }], tip: "Evenings, 7–9pm, when people unwind." },
  linkedin: { label: "LinkedIn", color: "#0A66C2", fg: "#fff", limit: 3000, slots: [{ dow: 2, h: 8 }, { dow: 3, h: 9 }, { dow: 4, h: 8 }], tip: "Tue–Thu before the workday starts." },
};

export const PLATFORM_KEYS = Object.keys(PLATFORMS) as PlatformKey[];

export function PlatformIcon({ p, size = 20, ...rest }: { p: string; size?: number } & SVGProps<SVGSVGElement>) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "currentColor", ...rest };
  switch (p) {
    case "youtube":
      return (
        <svg {...common}>
          <path fillRule="evenodd" d="M21.6 7.2a2.5 2.5 0 0 0-1.76-1.77C18.3 5 12 5 12 5s-6.3 0-7.84.43A2.5 2.5 0 0 0 2.4 7.2C2 8.76 2 12 2 12s0 3.24.4 4.8a2.5 2.5 0 0 0 1.76 1.77C5.7 19 12 19 12 19s6.3 0 7.84-.43a2.5 2.5 0 0 0 1.76-1.77C22 15.24 22 12 22 12s0-3.24-.4-4.8zM10 15V9l5.2 3z" />
        </svg>
      );
    case "instagram":
      return (
        <svg {...common} fill="none" stroke="currentColor" strokeWidth={2}>
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.3" cy="6.7" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case "x":
      return (
        <svg {...common}>
          <path d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.8-6.3L5.4 21H2.3l7.2-8.3L2 3h6.4l4.4 5.8L17.8 3zm-1.1 16.2h1.7L7.4 4.7H5.6l11.1 14.5z" />
        </svg>
      );
    case "facebook":
      return (
        <svg {...common}>
          <path d="M14 8.5V6.9c0-.8.2-1.2 1.3-1.2H17V3h-2.5C11.8 3 10.5 4.5 10.5 6.8v1.7H8v3h2.5V21H14v-9.5h2.6l.4-3z" />
        </svg>
      );
    case "tiktok":
      return (
        <svg {...common}>
          <path d="M16.5 3c.3 2.2 1.6 3.6 3.8 3.8v3a7 7 0 0 1-3.7-1.2v6.2a5.6 5.6 0 1 1-5.6-5.6c.3 0 .6 0 .9.1v3.1a2.6 2.6 0 1 0 1.7 2.4V3z" />
        </svg>
      );
    case "linkedin":
      return (
        <svg {...common}>
          <path d="M4.5 9h3v10.5h-3zM6 4a1.7 1.7 0 1 1 0 3.4A1.7 1.7 0 0 1 6 4zm4 5h2.9v1.4c.4-.8 1.5-1.7 3.1-1.7 3.2 0 3.8 2.1 3.8 4.9v5.9h-3v-5.2c0-1.3 0-2.9-1.8-2.9s-2 1.4-2 2.8v5.3h-3z" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <path d="M10.6 13.4a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 1.4 1.4 1-1a2 2 0 1 1 2.9 2.9l-3 3a2 2 0 0 1-2.9 0zm2.8-2.8a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1-1.4-1.4-1 1a2 2 0 1 1-2.9-2.9l3-3a2 2 0 0 1 2.9 0z" />
        </svg>
      );
  }
}

export function PlatformBadge({ p, size = 32 }: { p: string; size?: number }) {
  const meta = PLATFORMS[p as PlatformKey];
  return (
    <span
      className="inline-grid shrink-0 place-items-center rounded-xl border-2 border-ink"
      style={{ width: size, height: size, background: meta?.color ?? "#17130F", color: meta?.fg ?? "#fff" }}
    >
      <PlatformIcon p={p} size={Math.round(size * 0.55)} />
    </span>
  );
}
