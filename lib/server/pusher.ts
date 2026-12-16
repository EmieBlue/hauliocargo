import "server-only";
import PusherServer from "pusher";

/**
 * Replaces Supabase Realtime's publication-based push with an explicit
 * trigger after each write — Neon has nothing that replicates row changes
 * on its own, so every write route calls one of these right after its
 * insert is confirmed (never before).
 */
const pusher = new PusherServer({
  appId: process.env.PUSHER_APP_ID!,
  key: process.env.NEXT_PUBLIC_PUSHER_KEY!,
  secret: process.env.PUSHER_SECRET!,
  cluster: process.env.NEXT_PUBLIC_PUSHER_CLUSTER!,
  useTLS: true,
});

export function messagesChannel(bookingId: string): string {
  return `private-booking-${bookingId}-messages`;
}

export function locationChannel(bookingId: string): string {
  return `private-booking-${bookingId}-location`;
}

export type MessagePayload = { id: string; booking_id: string; sender_id: string; body: string; created_at: string };
export type LocationPayload = { lat: number; lng: number; recorded_at: string };

export async function triggerNewMessage(bookingId: string, message: MessagePayload): Promise<void> {
  await pusher.trigger(messagesChannel(bookingId), "message:new", message);
}

export async function triggerNewLocation(bookingId: string, ping: LocationPayload): Promise<void> {
  await pusher.trigger(locationChannel(bookingId), "location:new", ping);
}

/**
 * `channelName` is whatever Pusher's client posted to `/api/pusher/auth` —
 * parsed back into a booking id + which of the two channels above it is, so
 * the auth route can apply the right party check before authorizing it.
 */
export function parseChannelName(channelName: string): { bookingId: string; kind: "messages" | "location" } | null {
  const match = /^private-booking-(.+)-(messages|location)$/.exec(channelName);
  if (!match) return null;
  return { bookingId: match[1], kind: match[2] as "messages" | "location" };
}

export function authorizeChannel(socketId: string, channelName: string) {
  return pusher.authorizeChannel(socketId, channelName);
}
