import { fetchAdminStats } from "@/lib/server/admin";
import { requireAdmin } from "@/lib/server/auth";
import { handle } from "@/lib/server/http";

export async function GET() {
  return handle(async () => {
    await requireAdmin();
    return fetchAdminStats();
  });
}
