import { requireVerifiedDriver } from "@/lib/server/auth";
import { acceptJob } from "@/lib/server/bookings";
import { handle } from "@/lib/server/http";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { userId } = await requireVerifiedDriver();
    const { id } = await params;
    await acceptJob(userId, id);
    return null;
  });
}
