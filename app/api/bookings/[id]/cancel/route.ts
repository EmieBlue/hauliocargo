import { ApiError, requireVerifiedDriver } from "@/lib/server/auth";
import { cancelJob, fetchOwnJob } from "@/lib/server/bookings";
import { handle } from "@/lib/server/http";

function parseReasons(body: unknown): string[] {
  const reasons = (body as { reasons?: unknown } | null)?.reasons;
  if (!Array.isArray(reasons) || reasons.some((r) => typeof r !== "string")) {
    throw new ApiError(400, "Missing reasons.");
  }
  return reasons as string[];
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { userId } = await requireVerifiedDriver();
    const { id } = await params;
    const reasons = parseReasons(await request.json().catch(() => null));

    const job = await fetchOwnJob(userId, id);
    if (!job) throw new ApiError(404, "Job not found.");

    await cancelJob(userId, job, reasons);
    return null;
  });
}
