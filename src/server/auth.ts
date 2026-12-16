import { timingSafeEqual } from "node:crypto";
import { seal, unseal } from "./social/crypto";

export const COOKIE = "ks_auth";
export const authEnabled = () => !!(process.env.APP_PASSWORD || process.env.API_KEY);

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export const makeSession = () => seal({ v: 1 }, 7 * 24 * 3600);
export const validSession = (v: string | undefined) => !!unseal<{ v: number }>(v);

export function apiKeyOk(req: Request): boolean {
  const key = process.env.API_KEY;
  if (!key) return false;
  const given = req.headers.get("x-api-key") || req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  return !!given && safeEqual(given, key);
}
