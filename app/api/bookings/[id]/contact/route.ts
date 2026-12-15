import { requireProfile } from "@/lib/server/auth";
import { fetchBookingContact } from "@/lib/server/bookings";
import { handle } from "@/lib/server/http";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const profile = await requireProfile();
    const { id } = await params;
    return fetchBookingContact(profile, id);
  });
}
