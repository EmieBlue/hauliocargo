import { fetchAdminBookings } from "@/lib/server/admin";
import { requireAdmin } from "@/lib/server/auth";
import { handle } from "@/lib/server/http";
import type { BookingStatus } from "@/lib/bookings";

export async function GET(request: Request) {
  return handle(async () => {
    await requireAdmin();
    const status = new URL(request.url).searchParams.get("status") as BookingStatus | null;
    return fetchAdminBookings(status ?? undefined);
  });
}
