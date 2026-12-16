import { desc } from "drizzle-orm";
import { db } from "@/db";
import { brandPresets } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(await db.select().from(brandPresets).orderBy(desc(brandPresets.createdAt)));
}

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  if (!b.style || !String(b.name ?? "").trim()) return Response.json({ error: "Name required" }, { status: 400 });
  const [r] = await db.insert(brandPresets).values({ name: String(b.name).slice(0, 40), style: b.style }).returning();
  return Response.json(r);
}
