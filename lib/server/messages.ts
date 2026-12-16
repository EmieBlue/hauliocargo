import "server-only";
import type { MessageRow } from "@/lib/messages";
import { sql } from "@/lib/db";
import { ApiError, type Profile } from "./auth";
import { fetchBookingParties } from "./bookings";

/**
 * Neon-backed port of `lib/messages.ts` — replaces supabase/020_messages.sql's
 * RLS (that booking's own `customer_id` or `driver_id`, nobody else, no
 * admin exception) with the same explicit check used by the contact/rating
 * functions in `lib/server/bookings.ts`.
 */
async function assertParty(profile: Profile, bookingId: string): Promise<void> {
  const { customer_id, driver_id } = await fetchBookingParties(bookingId);
  const isParty = profile.userId === customer_id || (driver_id !== null && profile.userId === driver_id);
  if (!isParty) throw new ApiError(403, "Not authorized for this booking.");
}

export async function fetchMessagesForViewer(profile: Profile, bookingId: string): Promise<MessageRow[]> {
  await assertParty(profile, bookingId);
  const rows = await sql`
    select id, booking_id, sender_id, body, created_at from public.messages
    where booking_id = ${bookingId} order by created_at asc
  `;
  return rows as MessageRow[];
}

export async function sendMessageAsSender(profile: Profile, bookingId: string, body: string): Promise<MessageRow> {
  await assertParty(profile, bookingId);
  const trimmed = body.trim();
  if (!trimmed) throw new ApiError(400, "Type a message first.");

  const rows = await sql`
    insert into public.messages (booking_id, sender_id, body)
    values (${bookingId}, ${profile.userId}, ${trimmed})
    returning id, booking_id, sender_id, body, created_at
  `;
  return rows[0] as MessageRow;
}
