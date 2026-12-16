import { providerStatus } from "@/server/social/providers";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return Response.json(providerStatus(req));
}
