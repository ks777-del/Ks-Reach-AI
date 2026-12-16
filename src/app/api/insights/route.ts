import { sql } from "drizzle-orm";
import { db } from "@/db";
import { clips, projects, scheduledPosts, socialAccounts } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function GET() {
  const [t] = await db.execute<{ projects: number; clips: number; avg: number; minutes: number; top: number }>(sql`
    select
      (select count(*)::int from ${projects}) as projects,
      (select count(*)::int from ${clips}) as clips,
      coalesce((select round(avg(score))::int from ${clips}),0) as avg,
      coalesce((select round(sum(duration_sec)/60)::int from ${projects}),0) as minutes,
      coalesce((select max(score) from ${clips}),0) as top`).then((r) => r.rows);
  const [p] = await db.execute<{ scheduled: number; published: number; failed: number; accounts: number }>(sql`
    select
      (select count(*)::int from ${scheduledPosts} where status='scheduled') as scheduled,
      (select count(*)::int from ${scheduledPosts} where status='published') as published,
      (select count(*)::int from ${scheduledPosts} where status='failed') as failed,
      (select count(*)::int from ${socialAccounts}) as accounts`).then((r) => r.rows);
  const byPlatform = await db.execute<{ platform: string; n: number }>(sql`
    select a.platform, count(*)::int as n from ${scheduledPosts} sp join ${socialAccounts} a on a.id = sp.account_id group by a.platform`);
  const scoreBuckets = await db.execute<{ bucket: number; n: number }>(sql`
    select (score/10)*10 as bucket, count(*)::int as n from ${clips} group by 1 order by 1`);
  const topClips = await db.execute<{ id: string; title: string; score: number }>(sql`
    select id, title, score from ${clips} order by score desc limit 5`);
  return Response.json({ totals: t, posts: p, byPlatform: byPlatform.rows, scoreBuckets: scoreBuckets.rows, topClips: topClips.rows });
}
