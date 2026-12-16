import { runDuePosts } from "@/server/social/publish";

export const dynamic = "force-dynamic";

export async function POST() {
  return Response.json({ published: await runDuePosts() });
}
export const GET = POST;
