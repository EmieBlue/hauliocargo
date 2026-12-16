import "server-only";
import type { BookingFields, BookingStatus, BookingType, HistoryRow, JobRow, MatchedDriverVehicle } from "@/lib/bookings";
import { sql } from "@/lib/db";
import { assistantCountValue, quotePrice, straightLineKm } from "@/lib/pricing";
import { ApiError, assertVerifiedDriver, type Profile } from "./auth";

/**
 * Neon-backed port of the core booking lifecycle from `lib/bookings.ts`
 * (client-side, Supabase) — every RLS check that file relied on is now an
 * explicit check here, since Neon has nothing in front of it to enforce
 * one. Types are imported from `lib/bookings.ts` (type-only — erased at
 * compile time, so this stays a separate server-only module, not a runtime
 * dependency on that "use client" file) to avoid drift between the two
 * during the migration.
 *
 * Column list mirrors `lib/bookings.ts`'s `JOB_COLUMNS` — duplicated per
 * query rather than shared, since Neon's tagged-template `sql` parameterizes
 * every `${}`, so a column list can't be interpolated as raw SQL the way
 * PostgREST's `.select(JOB_COLUMNS)` could.
 */

export const JOB_COLUMNS_SQL = `
  id, pickup_location, dropoff_location, pickup_lat, pickup_lng, dropoff_lat, dropoff_lng,
  scheduled_for, cargo_description, vehicle_category, vehicle_size, loading_assistants,
  cargo_photo_url, distance_km::float8 as distance_km, estimated_price::float8 as estimated_price,
  final_price::float8 as final_price, price_change_reason, cargo_weight_kg::float8 as cargo_weight_kg,
  cargo_volume_m3::float8 as cargo_volume_m3, status, driver_id, customer_id,
  customer_confirmed_departure_at
`;

/** `customer_id = userId` is the only check migration 005's insert policy ever made — no role check. */
export async function createBooking(
  userId: string,
  type: BookingType,
  fields: BookingFields,
): Promise<string> {
  const rows = await sql`
    insert into public.bookings (
      customer_id, booking_type, pickup_location, dropoff_location,
      pickup_lng, pickup_lat, dropoff_lng, dropoff_lat, scheduled_for,
      cargo_description, vehicle_size, vehicle_category, cargo_photo_url,
      loading_assistants, distance_km, estimated_price, cargo_weight_kg, cargo_volume_m3
    ) values (
      ${userId}, ${type}, ${fields.pickupLocation.trim()}, ${fields.dropoffLocation.trim()},
      ${fields.pickupCenter?.[0] ?? null}, ${fields.pickupCenter?.[1] ?? null},
      ${fields.dropoffCenter?.[0] ?? null}, ${fields.dropoffCenter?.[1] ?? null},
      ${fields.scheduledFor}, ${fields.cargoDescription.trim()}, ${fields.vehicleSize},
      ${fields.vehicleCategory}, ${fields.cargoPhotoUrl ?? null}, ${fields.loadingAssistants ?? null},
      ${fields.distanceKm ?? null}, ${fields.estimatedPrice ?? null},
      ${fields.cargoWeightKg ?? null}, ${fields.cargoVolumeM3 ?? null}
    )
    returning id
  `;
  return rows[0].id as string;
}

/** Replaces migration 015's "pending, unclaimed, visible to a verified driver" read policy. */
export async function fetchAvailableJobs(): Promise<JobRow[]> {
  const rows = await sql`
    select ${sql.unsafe(JOB_COLUMNS_SQL)} from public.bookings
    where driver_id is null and status = 'pending'
    order by created_at desc
  `;
  return rows as JobRow[];
}

/** The signed-in driver's own jobs, any status. */
export async function fetchMyJobs(driverId: string): Promise<JobRow[]> {
  const rows = await sql`
    select ${sql.unsafe(JOB_COLUMNS_SQL)} from public.bookings
    where driver_id = ${driverId}
    order by created_at desc
  `;
  return rows as JobRow[];
}

/** Open-or-own, same shape as migration 015's SELECT policy — used by the detail view and by decline (open jobs can be declined without having been claimed). */
export async function fetchJob(driverId: string, bookingId: string): Promise<JobRow | null> {
  const rows = await sql`
    select ${sql.unsafe(JOB_COLUMNS_SQL)} from public.bookings
    where id = ${bookingId}
      and ((driver_id is null and status = 'pending') or driver_id = ${driverId})
  `;
  return (rows[0] as JobRow) ?? null;
}

/** Strictly the driver's own job, any status — for actions (cancel/complete) that only apply once claimed. */
export async function fetchOwnJob(driverId: string, bookingId: string): Promise<JobRow | null> {
  const rows = await sql`
    select ${sql.unsafe(JOB_COLUMNS_SQL)} from public.bookings
    where id = ${bookingId} and driver_id = ${driverId}
  `;
  return (rows[0] as JobRow) ?? null;
}

/**
 * Generalizes `fetchJob` to every role, for `GET /api/bookings/[id]` — the
 * customer's own booking-detail page needs this same row, just through a
 * different check than the driver's open-or-own one (migration 015 scoped
 * the original RLS to "customer, driver or admin", not just drivers).
 */
export async function fetchJobForViewer(profile: Profile, bookingId: string): Promise<JobRow | null> {
  if (profile.role === "driver") {
    await assertVerifiedDriver(profile);
    return fetchJob(profile.userId, bookingId);
  }
  if (profile.role === "customer") {
    const rows = await sql`
      select ${sql.unsafe(JOB_COLUMNS_SQL)} from public.bookings
      where id = ${bookingId} and customer_id = ${profile.userId}
    `;
    return (rows[0] as JobRow) ?? null;
  }
  // admin — no restriction, same as migration 015's is_admin() clause.
  const rows = await sql`select ${sql.unsafe(JOB_COLUMNS_SQL)} from public.bookings where id = ${bookingId}`;
  return (rows[0] as JobRow) ?? null;
}

/**
 * Shared by the contact/vehicle/rating checks below (and, exported, by the
 * messages/location routes and `/api/pusher/auth`) — all of them need to
 * know who's actually on the booking before saying anything about it.
 */
export async function fetchBookingParties(bookingId: string): Promise<{ customer_id: string; driver_id: string | null; status: BookingStatus }> {
  const rows = await sql`select customer_id, driver_id, status from public.bookings where id = ${bookingId}`;
  if (rows.length === 0) throw new ApiError(404, "Booking not found.");
  return rows[0] as { customer_id: string; driver_id: string | null; status: BookingStatus };
}

export type BookingContact = { first_name: string; last_name: string; phone: string; avatar_path: string | null };

/**
 * Unifies two one-off Supabase lookups that used to live directly on each
 * page (the driver's need for the customer's contact info, the customer's
 * need for the driver's) into one: whichever party is asking, return the
 * *other* party's name/phone. Replaces migration 015's cross-table
 * "assigned party reads matched profile" policies. `avatar_path` rides
 * along too — this is also what the customer bookings page now uses to
 * find the matched driver's avatar path, since that used to be its own
 * direct `profiles` read.
 */
export async function fetchBookingContact(profile: Profile, bookingId: string): Promise<BookingContact | null> {
  const { customer_id, driver_id } = await fetchBookingParties(bookingId);

  let otherId: string | null;
  if (profile.userId === customer_id) otherId = driver_id;
  else if (driver_id && profile.userId === driver_id) otherId = customer_id;
  else throw new ApiError(403, "Not authorized for this booking.");

  if (!otherId) return null;
  const rows = await sql`select first_name, last_name, phone, avatar_path from public.profiles where id = ${otherId}`;
  return (rows[0] as BookingContact) ?? null;
}

/** Replaces the `get_matched_driver_vehicle` RPC (migration 021) with a plain join — the RPC's own `security definer` body did this same `auth.uid()` check internally. */
export async function fetchMatchedVehicle(profile: Profile, bookingId: string): Promise<MatchedDriverVehicle | null> {
  const { customer_id, driver_id } = await fetchBookingParties(bookingId);
  if (profile.userId !== customer_id && profile.userId !== driver_id) {
    throw new ApiError(403, "Not authorized for this booking.");
  }
  if (!driver_id) return null;

  const rows = await sql`
    select vehicle_make, vehicle_model, vehicle_year, vehicle_color, vehicle_registration_no, vehicle_type
    from public.driver_applications where profile_id = ${driver_id}
  `;
  return (rows[0] as MatchedDriverVehicle) ?? null;
}

/** Replaces migration 030's `customer_id = auth.uid()` update policy — informational only, doesn't touch `status`. */
export async function confirmCustomerDeparture(customerId: string, bookingId: string): Promise<void> {
  const rows = await sql`
    update public.bookings set customer_confirmed_departure_at = now()
    where id = ${bookingId} and customer_id = ${customerId}
    returning id
  `;
  if (rows.length === 0) throw new ApiError(404, "Booking not found.");
}

/** Conditional claim — the WHERE clause is the race guard: first request to land wins. */
export async function acceptJob(driverId: string, bookingId: string): Promise<void> {
  const rows = await sql`
    update public.bookings
    set driver_id = ${driverId}, status = 'confirmed'
    where id = ${bookingId} and status = 'pending' and driver_id is null
    returning id
  `;
  if (rows.length === 0) {
    throw new ApiError(409, "This job was just taken by another driver.");
  }
}

const NEXT_STATUS: Partial<Record<BookingStatus, BookingStatus>> = {
  confirmed: "heading_to_pickup",
  heading_to_pickup: "arrived_at_pickup",
  arrived_at_pickup: "heading_to_dropoff",
};

export async function advanceJob(
  driverId: string,
  bookingId: string,
  currentStatus: BookingStatus,
): Promise<void> {
  const next = NEXT_STATUS[currentStatus];
  if (!next) throw new ApiError(400, "This job can't move forward from here.");

  const rows = await sql`
    update public.bookings
    set status = ${next}
    where id = ${bookingId} and driver_id = ${driverId}
    returning id
  `;
  if (rows.length === 0) throw new ApiError(404, "Job not found.");
}

// Not a number with special significance — a reasonable starting point for
// "the trip ran meaningfully longer than planned," matching lib/bookings.ts.
const DISTANCE_OVERRUN_THRESHOLD = 1.15;

/**
 * `job` is always server-fetched (`fetchOwnJob`) by the caller, never
 * client-supplied — unlike the Supabase version, which trusted the
 * already-loaded React state, there's no RLS backstop here, so trusting a
 * client-sent distance/price to compute the final price would let a driver
 * forge their own payout.
 */
export async function completeTrip(driverId: string, job: JobRow): Promise<void> {
  const pings = await sql`
    select lat, lng, recorded_at from public.booking_locations
    where booking_id = ${job.id}
    order by recorded_at asc
  `;

  let finalPrice: number | null = null;
  let reason: string | null = null;

  if (pings.length >= 2 && job.distance_km != null && job.estimated_price != null) {
    let actualKm = 0;
    for (let i = 1; i < pings.length; i++) {
      actualKm += straightLineKm(
        [pings[i - 1].lng as number, pings[i - 1].lat as number],
        [pings[i].lng as number, pings[i].lat as number],
      );
    }
    if (actualKm > job.distance_km * DISTANCE_OVERRUN_THRESHOLD) {
      const assistants = assistantCountValue(job.loading_assistants);
      finalPrice = quotePrice(
        actualKm,
        assistants,
        job.vehicle_size,
        job.cargo_weight_kg ?? 0,
        job.cargo_volume_m3 ?? 0,
      );
      const percentOver = Math.round(((actualKm - job.distance_km) / job.distance_km) * 100);
      reason = `Trip covered about ${percentOver}% more distance than estimated (traffic or a longer route).`;
    }
  }

  const rows = await sql`
    update public.bookings
    set status = 'completed', final_price = ${finalPrice}, price_change_reason = ${reason}
    where id = ${job.id} and driver_id = ${driverId}
    returning id
  `;
  if (rows.length === 0) throw new ApiError(404, "Job not found.");
}

/** Display fields worth snapshotting — once another driver accepts the job, this driver's own open-job read access is gone (see `fetchJob`), so their history needs its own copy rather than a join. */
function jobSnapshot(job: JobRow) {
  return {
    pickup_location: job.pickup_location,
    dropoff_location: job.dropoff_location,
    cargo_description: job.cargo_description,
    vehicle_size: job.vehicle_size,
    vehicle_category: job.vehicle_category,
    scheduled_for: job.scheduled_for,
  };
}

export async function declineJob(driverId: string, job: JobRow, reasons: string[]): Promise<void> {
  const snap = jobSnapshot(job);
  await sql`
    insert into public.job_declines (
      booking_id, driver_id, reasons, pickup_location, dropoff_location,
      cargo_description, vehicle_size, vehicle_category, scheduled_for
    ) values (
      ${job.id}, ${driverId}, ${reasons}, ${snap.pickup_location}, ${snap.dropoff_location},
      ${snap.cargo_description}, ${snap.vehicle_size}, ${snap.vehicle_category}, ${snap.scheduled_for}
    )
  `;
}

export async function fetchDeclinedJobIds(driverId: string): Promise<string[]> {
  const rows = await sql`select booking_id from public.job_declines where driver_id = ${driverId}`;
  return rows.map((row) => row.booking_id as string);
}

/** Releases an accepted job back to the open pool rather than ending the customer's request. */
export async function cancelJob(driverId: string, job: JobRow, reasons: string[]): Promise<void> {
  const rows = await sql`
    update public.bookings
    set driver_id = null, status = 'pending'
    where id = ${job.id} and driver_id = ${driverId}
    returning id
  `;
  if (rows.length === 0) throw new ApiError(404, "Job not found.");

  const snap = jobSnapshot(job);
  try {
    await sql`
      insert into public.job_cancellations (
        booking_id, driver_id, reasons, pickup_location, dropoff_location,
        cargo_description, vehicle_size, vehicle_category, scheduled_for
      ) values (
        ${job.id}, ${driverId}, ${reasons}, ${snap.pickup_location}, ${snap.dropoff_location},
        ${snap.cargo_description}, ${snap.vehicle_size}, ${snap.vehicle_category}, ${snap.scheduled_for}
      )
    `;
  } catch (err) {
    // The cancel itself already took effect — recording why is secondary.
    console.error("log job cancellation failed", err);
  }
}

const HISTORY_COLUMNS_SQL = `
  id, booking_id, reasons, pickup_location, dropoff_location,
  cargo_description, vehicle_size, vehicle_category, scheduled_for, created_at
`;

export async function fetchDeclineHistory(driverId: string): Promise<HistoryRow[]> {
  const rows = await sql`
    select ${sql.unsafe(HISTORY_COLUMNS_SQL)} from public.job_declines
    where driver_id = ${driverId} order by created_at desc
  `;
  return rows as HistoryRow[];
}

export async function fetchCancellationHistory(driverId: string): Promise<HistoryRow[]> {
  const rows = await sql`
    select ${sql.unsafe(HISTORY_COLUMNS_SQL)} from public.job_cancellations
    where driver_id = ${driverId} order by created_at desc
  `;
  return rows as HistoryRow[];
}

// ---------------------------------------------------------------------------
// Driver ratings — replaces supabase/018_driver_ratings.sql
// ---------------------------------------------------------------------------

/**
 * Submitted by the customer once a booking is completed. `driverId` is no
 * longer a client-supplied argument (unlike the Supabase version, which
 * trusted the caller and let the insert policy catch a mismatch) — it's
 * read off the booking row itself, same hardening reasoning as
 * `completeTrip`. Replicates the insert policy's three checks: the caller
 * really is this booking's customer, it really has this driver assigned,
 * and it's actually completed.
 */
export async function submitDriverRating(
  customerId: string,
  bookingId: string,
  stars: number,
  comment: string | null,
): Promise<void> {
  const { customer_id, driver_id, status } = await fetchBookingParties(bookingId);
  if (customer_id !== customerId) throw new ApiError(403, "Not authorized for this booking.");
  if (!driver_id) throw new ApiError(400, "This booking has no assigned driver yet.");
  if (status !== "completed") throw new ApiError(400, "This booking isn't completed yet.");

  await sql`
    insert into public.driver_ratings (booking_id, driver_id, customer_id, stars, comment)
    values (${bookingId}, ${driver_id}, ${customerId}, ${stars}, ${comment})
  `;
}

/** Whether this booking has been rated — readable by either party, same as migration 018's two SELECT policies. */
export async function fetchBookingRating(profile: Profile, bookingId: string): Promise<{ stars: number } | null> {
  const rows = await sql`
    select stars from public.driver_ratings
    where booking_id = ${bookingId} and (customer_id = ${profile.userId} or driver_id = ${profile.userId})
  `;
  return (rows[0] as { stars: number }) ?? null;
}

/** The signed-in driver's own average rating. */
export async function fetchDriverRatingSummary(driverId: string): Promise<{ average: number | null; count: number }> {
  const rows = await sql`select stars from public.driver_ratings where driver_id = ${driverId}`;
  if (rows.length === 0) return { average: null, count: 0 };
  const average = rows.reduce((sum, row) => sum + (row.stars as number), 0) / rows.length;
  return { average, count: rows.length };
}

// ---------------------------------------------------------------------------
// Live location — replaces supabase/028_booking_live_location.sql, pushed
// over Pusher instead of Supabase Realtime (see lib/server/pusher.ts).
// ---------------------------------------------------------------------------

export type LocationPing = { lat: number; lng: number; recorded_at: string };

/** Party or admin, same three-way shape as the original SELECT policy. */
export async function fetchLatestLocationForViewer(profile: Profile, bookingId: string): Promise<LocationPing | null> {
  const { customer_id, driver_id } = await fetchBookingParties(bookingId);
  const isParty = profile.userId === customer_id || (driver_id !== null && profile.userId === driver_id);
  if (!isParty && profile.role !== "admin") throw new ApiError(403, "Not authorized for this booking.");

  const rows = await sql`
    select lat, lng, recorded_at from public.booking_locations
    where booking_id = ${bookingId} order by recorded_at desc limit 1
  `;
  return (rows[0] as LocationPing) ?? null;
}

/**
 * Only the booking's own assigned driver — same `driver_id = auth.uid()`
 * check the original insert policy made, no separate verified-driver check
 * (the original never re-checked that either, and only a verified driver
 * could have become `driver_id` in the first place via `acceptJob`).
 */
export async function insertLocationPing(driverId: string, bookingId: string, lat: number, lng: number): Promise<LocationPing> {
  const { driver_id } = await fetchBookingParties(bookingId);
  if (driver_id !== driverId) throw new ApiError(403, "Not authorized for this booking.");

  const rows = await sql`
    insert into public.booking_locations (booking_id, lat, lng)
    values (${bookingId}, ${lat}, ${lng})
    returning lat, lng, recorded_at
  `;
  return rows[0] as LocationPing;
}
