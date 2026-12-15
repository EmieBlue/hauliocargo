import { requireVerifiedDriver } from "@/lib/server/auth";
import { fetchDeclinedJobIds } from "@/lib/server/bookings";
import { handle } from "@/lib/server/http";

export async function GET() {
  return handle(async () => {
    const { userId } = await requireVerifiedDriver();
    return fetchDeclinedJobIds(userId);
  });
}
