import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, apiKeyOk, authEnabled, validSession } from "@/server/auth";

const PUBLIC = ["/login", "/api/login", "/api/logout", "/api/health", "/api/public/", "/api/media/", "/s/"];

/** Optional shared-password / API-key gate. Does nothing unless APP_PASSWORD or API_KEY is set in .env. */
export function proxy(req: NextRequest) {
  if (!authEnabled()) return NextResponse.next();
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(p.endsWith("/") ? p : p + "/"))) return NextResponse.next();
  if (apiKeyOk(req)) return NextResponse.next();
  if (process.env.APP_PASSWORD && validSession(req.cookies.get(COOKIE)?.value)) return NextResponse.next();

  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = `?next=${encodeURIComponent(pathname + req.nextUrl.search)}`;
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/app/:path*", "/api/:path*"] };
