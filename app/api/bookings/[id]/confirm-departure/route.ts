import { ApiError, requireProfile } from "@/lib/server/auth";
import { confirmCustomerDeparture } from "@/lib/server/bookings";
import { handle } from "@/lib/server/http";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const profile = await requireProfile();
    if (profile.role !== "customer") throw new ApiError(403, "Customer account required.");
    const { id } = await params;
    await confirmCustomerDeparture(profile.userId, id);
    return null;
  });
}
