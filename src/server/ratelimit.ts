import { getRedis } from "./jobs";

const mem = new Map<string, { n: number; reset: number }>();

function ipOf(req: Request): string {
  const f = req.headers.get("x-forwarded-for");
  return (f?.split(",")[0] || req.headers.get("x-real-ip") || "local").trim();
}

/** Increment a fixed-window counter. Uses Redis (shared by web replicas) and falls back to process memory if Redis is down. */
export async function hit(key: string, windowSec: number): Promise<number> {
  try {
    const r = getRedis();
    const k = `rl:${key}:${Math.floor(Date.now() / 1000 / windowSec)}`;
    const n = await Promise.race([r.incr(k), new Promise<never>((_, rej) => setTimeout(() => rej(new Error("redis timeout")), 400))]);
    if (n === 1) void r.expire(k, windowSec + 5).catch(() => {});
    return n;
  } catch {
    const now = Date.now();
    const e = mem.get(key);
    if (!e || e.reset < now) {
      if (mem.size > 5000) for (const [k, v] of mem) if (v.reset < now) mem.delete(k);
      mem.set(key, { n: 1, reset: now + windowSec * 1000 });
      return 1;
    }
    return ++e.n;
  }
}

const num = (name: string, d: number) => (Number(process.env[name]) > 0 ? Number(process.env[name]) : d);

/**
 * Per-IP limit plus a looser global one. Returns a 429 Response when exceeded, otherwise null.
 * Override with RATE_<NAME>_MAX / RATE_<NAME>_WINDOW (seconds); RATE_LIMIT=0 turns everything off.
 */
export async function limit(req: Request, name: string, max: number, windowSec = 60): Promise<Response | null> {
  if (process.env.RATE_LIMIT === "0") return null;
  const up = name.toUpperCase();
  const m = num(`RATE_${up}_MAX`, max);
  const w = num(`RATE_${up}_WINDOW`, windowSec);
  const [mine, all] = await Promise.all([hit(`${name}:${ipOf(req)}`, w), hit(`${name}:*`, w)]);
  if (mine > m || all > m * num("RATE_GLOBAL_FACTOR", 20)) {
    return Response.json({ error: "Too many requests. Please wait a moment and try again." }, { status: 429, headers: { "Retry-After": String(w) } });
  }
  return null;
}
