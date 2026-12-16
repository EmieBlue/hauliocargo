import { ApiError, requireProfile } from "@/lib/server/auth";
import { fetchLatestLocationForViewer, insertLocationPing } from "@/lib/server/bookings";
import { handle } from "@/lib/server/http";
import { triggerNewLocation } from "@/lib/server/pusher";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const profile = await requireProfile();
    const { id } = await params;
    return fetchLatestLocationForViewer(profile, id);
  });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const profile = await requireProfile();
    const { id } = await params;

    const body = (await request.json().catch(() => null)) as { lat?: unknown; lng?: unknown } | null;
    if (typeof body?.lat !== "number" || typeof body?.lng !== "number") {
      throw new ApiError(400, "Missing lat/lng.");
    }

    const ping = await insertLocationPing(profile.userId, id, body.lat, body.lng);
    await triggerNewLocation(id, ping);
    return ping;
  });
}
