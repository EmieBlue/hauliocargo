"use client";

import PusherClient from "pusher-js";

/**
 * One shared connection per browser tab — a page like the customer bookings
 * page runs both a chat subscription and a GPS subscription at once, and
 * both should ride the same socket rather than each opening its own.
 */
let client: PusherClient | null = null;

export function getPusherClient(): PusherClient | null {
  const key = process.env.NEXT_PUBLIC_PUSHER_KEY;
  const cluster = process.env.NEXT_PUBLIC_PUSHER_CLUSTER;
  if (!key || !cluster) return null;

  if (!client) {
    client = new PusherClient(key, {
      cluster,
      channelAuthorization: { endpoint: "/api/pusher/auth", transport: "ajax" },
    });
  }
  return client;
}
