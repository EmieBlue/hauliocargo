"use client";

import type { AuthResult } from "./auth";

/**
 * Shared by `lib/bookings.ts` and `lib/messages.ts` — every Neon-backed API
 * route under `app/api/**` replies in this exact
 * `{ok:true,data}|{ok:false,message}` shape (see `lib/server/http.ts`'s
 * `handle()`), so this just forwards it.
 */
export async function apiFetch<T>(input: string, init?: RequestInit): Promise<AuthResult<T>> {
  try {
    const res = await fetch(input, {
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
    });
    return (await res.json()) as AuthResult<T>;
  } catch (error) {
    console.error(`request to ${input} failed`, error);
    return { ok: false, message: "That didn't go through. Please try again." };
  }
}
