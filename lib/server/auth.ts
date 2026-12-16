import "server-only";
import { auth } from "@clerk/nextjs/server";
import { sql } from "@/lib/db";

/**
 * Thrown by any `lib/server/*` function to signal an HTTP status + message —
 * caught once, centrally, by `lib/server/http.ts`'s `handle()` wrapper, so
 * individual functions read like the Supabase versions they replace (throw
 * on the error path) instead of threading a result type through everything.
 */
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export type Role = "customer" | "driver" | "admin";

export type Profile = { userId: string; role: Role };

/**
 * Replaces every plain "RLS requires a signed-in user" check (e.g.
 * `supabase/005_bookings.sql`'s customer-owns-row policies). 401s if signed
 * out, 403s if somehow signed in via Clerk with no matching `profiles` row.
 */
export async function requireProfile(): Promise<Profile> {
  const { userId } = await auth();
  if (!userId) throw new ApiError(401, "Please sign in again.");

  const rows = await sql`select role from public.profiles where id = ${userId}`;
  if (rows.length === 0) throw new ApiError(403, "No profile found for this account.");

  return { userId, role: rows[0].role as Role };
}

/**
 * Replaces `supabase/015_bookings_driver_assignment.sql`'s verified-driver
 * check (`exists (select 1 from driver_applications where profile_id =
 * auth.uid() and status = 'verified')`). Split from `requireVerifiedDriver`
 * so a route that already has a `Profile` (e.g. the generalized
 * `GET /api/bookings/[id]`, which branches by role) can assert verification
 * without a redundant `requireProfile()` round-trip.
 */
export async function assertVerifiedDriver(profile: Profile): Promise<void> {
  if (profile.role !== "driver") throw new ApiError(403, "Driver account required.");

  const rows = await sql`
    select status from public.driver_applications where profile_id = ${profile.userId}
  `;
  if (rows.length === 0 || rows[0].status !== "verified") {
    throw new ApiError(403, "Verified driver account required.");
  }
}

export async function requireVerifiedDriver(): Promise<Profile> {
  const profile = await requireProfile();
  await assertVerifiedDriver(profile);
  return profile;
}

/** Replaces every `public.is_admin()` RLS check (migrations 023-026). */
export function assertAdmin(profile: Profile): void {
  if (profile.role !== "admin") throw new ApiError(403, "Admins only.");
}

export async function requireAdmin(): Promise<Profile> {
  const profile = await requireProfile();
  assertAdmin(profile);
  return profile;
}
