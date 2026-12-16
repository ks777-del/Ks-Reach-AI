import { NextResponse } from "next/server";
import { COOKIE, makeSession, safeEqual } from "@/server/auth";
import { limit } from "@/server/ratelimit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const limited = await limit(req, "login", 10, 15 * 60);
  if (limited) return limited;
  const pw = process.env.APP_PASSWORD;
  const b = await req.json().catch(() => ({}));
  if (!pw) return Response.json({ error: "No password is set on this server." }, { status: 400 });
  if (typeof b.password !== "string" || !safeEqual(b.password, pw)) return Response.json({ error: "Wrong password." }, { status: 401 });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, makeSession(), { httpOnly: true, sameSite: "lax", secure: req.headers.get("x-forwarded-proto") === "https" || new URL(req.url).protocol === "https:", path: "/", maxAge: 7 * 24 * 3600 });
  return res;
}
