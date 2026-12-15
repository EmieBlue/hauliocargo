import type { BookingStatus } from "@/lib/bookings";
import { ApiError, requireVerifiedDriver } from "@/lib/server/auth";
import { advanceJob } from "@/lib/server/bookings";
import { handle } from "@/lib/server/http";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { userId } = await requireVerifiedDriver();
    const { id } = await params;

    const body = (await request.json().catch(() => null)) as { currentStatus?: unknown } | null;
    const currentStatus = body?.currentStatus;
    if (typeof currentStatus !== "string") throw new ApiError(400, "Missing currentStatus.");

    await advanceJob(userId, id, currentStatus as BookingStatus);
    return null;
  });
}
