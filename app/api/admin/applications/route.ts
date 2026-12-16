import { fetchDriverApplications } from "@/lib/server/admin";
import { requireAdmin } from "@/lib/server/auth";
import { handle } from "@/lib/server/http";
import type { DriverStatus } from "@/lib/auth";

export async function GET(request: Request) {
  return handle(async () => {
    await requireAdmin();
    const status = new URL(request.url).searchParams.get("status") as DriverStatus | null;
    return fetchDriverApplications(status ?? undefined);
  });
}
