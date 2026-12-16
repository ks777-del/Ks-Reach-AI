import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { clips, projects, scheduledPosts, socialAccounts } from "@/db/schema";
import { runDuePosts } from "@/server/social/publish";

export const dynamic = "force-dynamic";

export async function GET() {
  const rows = await db
    .select({
      post: scheduledPosts,
      account: { id: socialAccounts.id, platform: socialAccounts.platform, handle: socialAccounts.handle, displayName: socialAccounts.displayName, status: socialAccounts.status },
      clip: { id: clips.id, title: clips.title, score: clips.score },
      project: { thumbnail: projects.thumbnail, kind: projects.kind, videoRef: projects.videoRef },
    })
    .from(scheduledPosts)
    .innerJoin(socialAccounts, eq(scheduledPosts.accountId, socialAccounts.id))
    .innerJoin(clips, eq(scheduledPosts.clipId, clips.id))
    .innerJoin(projects, eq(clips.projectId, projects.id))
    .orderBy(asc(scheduledPosts.scheduledAt));
  return Response.json(rows.map((r) => ({ ...r.post, account: r.account, clip: r.clip, project: r.project })));
}

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const accountIds: string[] = Array.isArray(b.accountIds) ? b.accountIds : [];
  const when = new Date(b.scheduledAt);
  if (!b.clipId) return Response.json({ error: "Pick a clip" }, { status: 400 });
  if (!accountIds.length) return Response.json({ error: "Select at least one account" }, { status: 400 });
  if (Number.isNaN(when.getTime())) return Response.json({ error: "Pick a valid date & time" }, { status: 400 });
  const known = await db.select({ id: socialAccounts.id, status: socialAccounts.status, token: socialAccounts.accessToken }).from(socialAccounts).where(inArray(socialAccounts.id, accountIds));
  const bad = known.find((a) => a.status !== "connected" || !a.token);
  if (bad || known.length !== accountIds.length) return Response.json({ error: "One of the selected accounts isn't connected. Reconnect it in Accounts." }, { status: 400 });
  const captions: Record<string, string> = b.captions ?? {};
  const created = await db
    .insert(scheduledPosts)
    .values(
      accountIds.map((accountId) => ({
        clipId: b.clipId,
        accountId,
        caption: String(captions[accountId] ?? b.caption ?? "").slice(0, 2200),
        hashtags: Array.isArray(b.hashtags) ? b.hashtags : [],
        scheduledAt: when,
      })),
    )
    .returning();
  await runDuePosts();
  return Response.json({ count: created.length });
}
