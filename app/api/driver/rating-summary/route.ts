import { ApiError, requireProfile } from "@/lib/server/auth";
import { fetchDriverRatingSummary } from "@/lib/server/bookings";
import { handle } from "@/lib/server/http";

export async function GET() {
  return handle(async () => {
    const profile = await requireProfile();
    if (profile.role !== "driver") throw new ApiError(403, "Driver account required.");
    return fetchDriverRatingSummary(profile.userId);
  });
}
