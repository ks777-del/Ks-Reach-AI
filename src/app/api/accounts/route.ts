import { desc } from "drizzle-orm";
import { db } from "@/db";
import { socialAccounts } from "@/db/schema";

export const dynamic = "force-dynamic";

/** Never returns tokens. Accounts are created only by the OAuth callback, so there is no POST. */
export async function GET() {
  const rows = await db
    .select({ id: socialAccounts.id, platform: socialAccounts.platform, handle: socialAccounts.handle, displayName: socialAccounts.displayName, avatar: socialAccounts.avatar, status: socialAccounts.status, expiresAt: socialAccounts.expiresAt, connectedAt: socialAccounts.connectedAt })
    .from(socialAccounts)
    .orderBy(desc(socialAccounts.connectedAt));
  return Response.json(rows);
}

export function POST() {
  return Response.json({ error: "Accounts are linked through each platform's sign-in. Use Connect on the Accounts page." }, { status: 410 });
}
