"use client";

import type { AuthResult } from "./auth";
import { apiFetch } from "./apiFetch";
import { getPusherClient } from "./pusherClient";

export type MessageRow = {
  id: string;
  booking_id: string;
  sender_id: string;
  body: string;
  created_at: string;
};

/**
 * Every message on a booking, oldest first — `lib/server/messages.ts`
 * scopes this to that booking's own customer or its currently assigned
 * driver (replacing supabase/020_messages.sql's RLS).
 */
export async function fetchMessages(bookingId: string): Promise<AuthResult<MessageRow[]>> {
  return apiFetch<MessageRow[]>(`/api/bookings/${bookingId}/messages`);
}

export async function sendMessage(bookingId: string, body: string): Promise<AuthResult<MessageRow>> {
  const trimmed = body.trim();
  if (!trimmed) return { ok: false, message: "Type a message first." };
  return apiFetch<MessageRow>(`/api/bookings/${bookingId}/messages`, {
    method: "POST",
    body: JSON.stringify({ body: trimmed }),
  });
}

/**
 * Live new-message updates for one booking's conversation — replaces
 * Supabase Realtime with a Pusher private channel; the route that writes
 * the message triggers this same event server-side right after its insert
 * (see `lib/server/pusher.ts`'s `triggerNewMessage`). Returns an
 * unsubscribe function, same shape as before.
 */
export function subscribeToMessages(bookingId: string, onInsert: (message: MessageRow) => void): () => void {
  const pusher = getPusherClient();
  if (!pusher) return () => {};

  const channelName = `private-booking-${bookingId}-messages`;
  const channel = pusher.subscribe(channelName);
  channel.bind("message:new", onInsert);

  return () => {
    channel.unbind("message:new", onInsert);
    pusher.unsubscribe(channelName);
  };
}
