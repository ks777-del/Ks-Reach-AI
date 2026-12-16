import { limit } from "@/server/ratelimit";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { clips, projects } from "@/db/schema";
import { enqueue } from "@/server/jobs";
import { BlockedUrlError, assertPublicUrl } from "@/server/netguard";
import { detectPlatform } from "@/server/source";

export const dynamic = "force-dynamic";

export async function GET() {
  const rows = await db
    .select({
      project: projects,
      clipCount: sql<number>`(select count(*)::int from ${clips} where ${clips.projectId} = ${projects.id})`,
      topScore: sql<number>`coalesce((select max(score) from ${clips} where ${clips.projectId} = ${projects.id}),0)::int`,
    })
    .from(projects)
    .orderBy(desc(projects.createdAt))
    .limit(60);
  return Response.json(
    rows.map((r) => ({ ...r.project, transcript: undefined, clipCount: r.clipCount, topScore: r.topScore })),
  );
}

export async function POST(req: Request) {
  { const l = await limit(req, "projects", 10, 3600); if (l) return l; }
  const body = await req.json().catch(() => ({}));
  const url = String(body.url ?? "").trim();
  if (!/^https?:\/\//i.test(url)) {
    return Response.json({ error: "Paste a full link starting with https://" }, { status: 400 });
  }
  try {
    // our own /api/media/ links are fine; anything else must be a public address
    if (!new URL(url).pathname.startsWith("/api/media/")) await assertPublicUrl(url);
  } catch (e) {
    return Response.json({ error: e instanceof BlockedUrlError ? e.message : "That doesn't look like a valid link." }, { status: 400 });
  }
  const platform = detectPlatform(url);
  const [p] = await db
    .insert(projects)
    .values({
      sourceUrl: url,
      platform,
      prompt: String(body.prompt ?? "").slice(0, 300),
      clipLength: ["15-30", "30-60", "60-90"].includes(body.clipLength) ? body.clipLength : "30-60",
      clipCount: Math.max(1, Math.min(10, Number(body.clipCount) || 6)),
      status: "processing",
      stage: "Queued",
      progress: 3,
      title: String(body.title ?? "") || "Analyzing…",
    })
    .returning();
  try {
    await enqueue("process", { projectId: p.id }, { key: p.id });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Queue unavailable";
    await db.update(projects).set({ status: "failed", stage: "Failed", error: msg }).where(eq(projects.id, p.id));
    return Response.json({ error: msg }, { status: 503 });
  }
  return Response.json({ id: p.id });
}
