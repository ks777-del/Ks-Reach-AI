import { eq } from "drizzle-orm";
import { db } from "@/db";
import { renders } from "@/db/schema";
import { workerCount } from "@/server/jobs";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [r] = await db.select().from(renders).where(eq(renders.id, id));
  if (!r) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json({ ...r, spec: undefined, workers: r.status === "queued" ? await workerCount() : undefined });
}
