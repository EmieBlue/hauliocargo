import { requireVerifiedDriver } from "@/lib/server/auth";
import { fetchAvailableJobs } from "@/lib/server/bookings";
import { handle } from "@/lib/server/http";

export async function GET() {
  return handle(async () => {
    await requireVerifiedDriver();
    return fetchAvailableJobs();
  });
}
