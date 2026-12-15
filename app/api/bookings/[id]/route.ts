import { requireVerifiedDriver } from "@/lib/server/auth";
import { fetchJob } from "@/lib/server/bookings";
import { handle } from "@/lib/server/http";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { userId } = await requireVerifiedDriver();
    const { id } = await params;
    return fetchJob(userId, id);
  });
}
