import { ApiError, requireVerifiedDriver } from "@/lib/server/auth";
import { completeTrip, fetchOwnJob } from "@/lib/server/bookings";
import { handle } from "@/lib/server/http";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { userId } = await requireVerifiedDriver();
    const { id } = await params;

    const job = await fetchOwnJob(userId, id);
    if (!job) throw new ApiError(404, "Job not found.");

    await completeTrip(userId, job);
    return null;
  });
}
