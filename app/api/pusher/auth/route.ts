import { NextResponse } from "next/server";
import { ApiError, requireProfile } from "@/lib/server/auth";
import { fetchBookingParties } from "@/lib/server/bookings";
import { authorizeChannel, parseChannelName } from "@/lib/server/pusher";

/**
 * Pusher's client posts here on every subscribe attempt — same-origin, so
 * Clerk's session cookie rides along automatically, same as any other
 * authenticated `fetch()` in this app. This is the realtime equivalent of
 * the RLS read policies on `messages`/`booking_locations`: a party who
 * fails the check below gets a non-2xx response, and Pusher's client
 * reports the subscription as failed. Pusher's own channel-auth protocol
 * expects its `{auth}` response verbatim, not this app's usual
 * `{ok,data}` wrapper — so this route doesn't go through `handle()`.
 */
export async function POST(request: Request) {
  try {
    const profile = await requireProfile();

    const form = await request.formData();
    const socketId = form.get("socket_id");
    const channelName = form.get("channel_name");
    if (typeof socketId !== "string" || typeof channelName !== "string") {
      throw new ApiError(400, "Missing socket_id or channel_name.");
    }

    const parsed = parseChannelName(channelName);
    if (!parsed) throw new ApiError(400, "Unrecognized channel.");

    const { customer_id, driver_id } = await fetchBookingParties(parsed.bookingId);
    const isParty = profile.userId === customer_id || (driver_id !== null && profile.userId === driver_id);
    const allowed = parsed.kind === "location" ? isParty || profile.role === "admin" : isParty;
    if (!allowed) throw new ApiError(403, "Not authorized for this channel.");

    return NextResponse.json(authorizeChannel(socketId, channelName));
  } catch (err) {
    if (err instanceof ApiError) {
      return NextResponse.json({ message: err.message }, { status: err.status });
    }
    console.error(err);
    return NextResponse.json({ message: "Something went wrong." }, { status: 500 });
  }
}
