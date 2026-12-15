"use client";

import type { AuthResult } from "./auth";
import { authEnabled, getClient } from "./supabase";

export type BookingType = "move" | "send" | "receive";

export type BookingFields = {
  pickupLocation: string;
  dropoffLocation: string;
  /** ISO datetime string, or null for "as soon as possible". */
  scheduledFor: string | null;
  cargoDescription: string;
  /** One of CARGO_CATEGORIES — both paths (AI or manual) always resolve one. */
  vehicleCategory: string;
  /** One of TRUCK_SIZES (10ft/15ft/20ft/26ft) — the real final answer. */
  vehicleSize: string;
  /** Storage path from `uploadCargoPhoto`, or null if no photo was attached. */
  cargoPhotoUrl?: string | null;
  /** One of LOADING_ASSISTANT_COUNTS, or null if no assistant was requested. */
  loadingAssistants?: string | null;
  /** Exact map points the customer picked, as [lng, lat], or null if they only typed. */
  pickupCenter?: [number, number] | null;
  dropoffCenter?: [number, number] | null;
  /** Trip distance and the total the customer saw before submitting. */
  distanceKm?: number | null;
  estimatedPrice?: number | null;
  /** Optional cargo size the customer entered — affects price, not routing. */
  cargoWeightKg?: number | null;
  cargoVolumeM3?: number | null;
};

const NOT_CONFIGURED = "Booking is not available yet. Please check back shortly.";

/**
 * Every booking-lifecycle function below talks to the Neon-backed API
 * routes under `app/api/bookings/**` instead of Supabase directly — the
 * routes already reply in this exact `{ok:true,data}|{ok:false,message}`
 * shape (see `lib/server/http.ts`'s `handle()`), so this just forwards it.
 */
async function apiFetch<T>(input: string, init?: RequestInit): Promise<AuthResult<T>> {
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

/**
 * Saves a booking request against the signed-in customer. Same shape used by
 * all three booking types (move/send/receive) — see `supabase/005_bookings.sql`.
 * No pricing or driver-matching yet; this only records what the customer
 * asked for.
 */
export async function createBooking(
  type: BookingType,
  fields: BookingFields,
): Promise<AuthResult<string>> {
  return apiFetch<string>("/api/bookings", {
    method: "POST",
    body: JSON.stringify({ type, fields }),
  });
}

/**
 * The customer's own, independent confirmation that the driver has set off
 * with their cargo — informational only (migration 030): it records a
 * timestamp alongside the driver's own self-reported status, it doesn't
 * change `bookings.status` or require the two to agree. Useful precisely
 * because location sharing (028) is opt-in and the driver could turn it off.
 */
export async function confirmCustomerDeparture(bookingId: string): Promise<AuthResult> {
  return apiFetch(`/api/bookings/${bookingId}/confirm-departure`, { method: "POST" });
}

/**
 * Uploads a cargo photo to the private `cargo-photos` bucket, under a path
 * prefixed with the signed-in customer's own id — same policy shape as
 * `uploadDriverDocument` in `lib/auth.ts`. Returns the storage path to save
 * against the booking, not a public URL (the bucket isn't public).
 */
export async function uploadCargoPhoto(file: File): Promise<AuthResult<string>> {
  if (!authEnabled) return { ok: false, message: NOT_CONFIGURED };
  const supabase = getClient();
  if (!supabase) return { ok: false, message: NOT_CONFIGURED };

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Please sign in again." };

  const path = `${user.id}/${Date.now()}-${file.name}`;
  const { error } = await supabase.storage.from("cargo-photos").upload(path, file, {
    upsert: false,
  });
  if (error) {
    console.error("cargo photo upload failed", error);
    return { ok: false, message: "That photo didn't upload. You can still submit without it." };
  }

  return { ok: true, data: path };
}

export type CargoAnalysis = { category: string | null; size: string | null };

/**
 * Sends a cargo photo to the `analyze-cargo` Supabase Edge Function, which
 * holds the Anthropic API key server-side and returns a suggested cargo
 * category and truck size — see supabase/functions/analyze-cargo/index.ts
 * for why this can't happen directly from the browser the way Mapbox's
 * calls do.
 */
export async function analyzeCargoPhoto(file: File): Promise<AuthResult<CargoAnalysis>> {
  if (!authEnabled) return { ok: false, message: NOT_CONFIGURED };
  const supabase = getClient();
  if (!supabase) return { ok: false, message: NOT_CONFIGURED };

  let base64: string;
  try {
    base64 = await fileToBase64(file);
  } catch (error) {
    console.error("cargo photo read failed", error);
    return { ok: false, message: "Couldn't read that photo. Please choose a size manually." };
  }

  const { data, error } = await supabase.functions.invoke("analyze-cargo", {
    body: { image: base64, mimeType: file.type },
  });
  if (error) {
    console.error("cargo analysis failed", error);
    return { ok: false, message: "SmartLoad couldn't look at that photo. Please choose a size manually." };
  }

  return { ok: true, data: data as CargoAnalysis };
}

// ---------------------------------------------------------------------------
// Driver jobs
// ---------------------------------------------------------------------------

// `in_progress`'s one "on the way" stage split into three real ones
// (migration 029) — heading to pickup, arrived at pickup, heading to the
// drop-off. `in_progress` itself is kept only so old `booking_status_events`
// history (a log, never rewritten) still type-checks; nothing writes it anymore.
export type BookingStatus =
  | "pending"
  | "confirmed"
  | "in_progress"
  | "heading_to_pickup"
  | "arrived_at_pickup"
  | "heading_to_dropoff"
  | "completed"
  | "cancelled";

/** The three stages during which the driver is actively working the job —
 * location sharing is available, and the live dot shows, throughout all three. */
export const ACTIVE_TRANSIT_STATUSES: BookingStatus[] = ["heading_to_pickup", "arrived_at_pickup", "heading_to_dropoff"];

export type JobRow = {
  id: string;
  pickup_location: string;
  dropoff_location: string;
  pickup_lat: number | null;
  pickup_lng: number | null;
  dropoff_lat: number | null;
  dropoff_lng: number | null;
  scheduled_for: string | null;
  cargo_description: string;
  vehicle_category: string;
  vehicle_size: string;
  loading_assistants: string | null;
  cargo_photo_url: string | null;
  distance_km: number | null;
  estimated_price: number | null;
  final_price: number | null;
  price_change_reason: string | null;
  cargo_weight_kg: number | null;
  cargo_volume_m3: number | null;
  status: BookingStatus;
  driver_id: string | null;
  customer_id: string;
  customer_confirmed_departure_at: string | null;
};

// Same field set as the customer side's own BOOKING_COLUMNS
// (app/dashboard/bookings/page.tsx) — a job is the same `bookings` row the
// customer sees, just through a driver's RLS instead of a customer's.
// Exported: lib/admin.ts reuses this verbatim for the admin Bookings
// section, which reads the same row shape through the admin's own RLS.
export const JOB_COLUMNS =
  "id, pickup_location, dropoff_location, pickup_lat, pickup_lng, dropoff_lat, dropoff_lng, scheduled_for, cargo_description, vehicle_category, vehicle_size, loading_assistants, cargo_photo_url, distance_km, estimated_price, final_price, price_change_reason, cargo_weight_kg, cargo_volume_m3, status, driver_id, customer_id, customer_confirmed_departure_at";

/**
 * Open jobs any verified driver can claim. Scoped server-side to pending,
 * unclaimed bookings for a verified driver (see `lib/server/bookings.ts`'s
 * `fetchAvailableJobs`, replacing migration 015's RLS).
 */
export async function fetchAvailableJobs(): Promise<AuthResult<JobRow[]>> {
  return apiFetch<JobRow[]>("/api/bookings/available");
}

/** The signed-in driver's own accepted/in-progress/completed jobs. */
export async function fetchMyJobs(): Promise<AuthResult<JobRow[]>> {
  return apiFetch<JobRow[]>("/api/bookings/mine");
}

/**
 * One job's full row, for the detail view — same role-branching check as
 * the two list fetches above (migration 015 for a driver; the customer and
 * admin branches are new in `fetchJobForViewer`, since this is also used by
 * the customer's own booking-detail page now).
 */
export async function fetchJob(bookingId: string): Promise<AuthResult<JobRow | null>> {
  return apiFetch<JobRow | null>(`/api/bookings/${bookingId}`);
}

/**
 * Claims an open job — a conditional update (only if still pending and
 * unclaimed) so two drivers racing for the same job can't both win: the
 * first request to land satisfies the route's own `where` clause and
 * succeeds, the second finds zero matching rows and 409s instead of
 * overwriting the first driver's claim.
 */
export async function acceptJob(bookingId: string): Promise<AuthResult> {
  return apiFetch(`/api/bookings/${bookingId}/accept`, { method: "POST" });
}

const NEXT_STATUS: Partial<Record<BookingStatus, BookingStatus>> = {
  confirmed: "heading_to_pickup",
  heading_to_pickup: "arrived_at_pickup",
  arrived_at_pickup: "heading_to_dropoff",
};

/**
 * Moves the driver's own job one step forward: confirmed → heading_to_pickup
 * → arrived_at_pickup → heading_to_dropoff. The last step, → completed, goes
 * through `completeTrip` instead — it also finalizes the price.
 */
export async function advanceJob(bookingId: string, currentStatus: BookingStatus): Promise<AuthResult> {
  if (!NEXT_STATUS[currentStatus]) return { ok: false, message: "This job can't move forward from here." };
  return apiFetch(`/api/bookings/${bookingId}/advance`, {
    method: "POST",
    body: JSON.stringify({ currentStatus }),
  });
}

/**
 * Ends the trip — heading_to_dropoff → completed, the one status transition
 * that isn't a plain `advanceJob` step, since it also finalizes the price.
 *
 * The price is never typed in by the driver: `lib/server/bookings.ts`'s
 * `completeTrip` sums the actual distance traveled from the trip's own
 * location pings (migration 028, `straightLineKm` between consecutive
 * pings) and compares it to the original estimate server-side, using the
 * job row it fetches itself rather than trusting the one already loaded in
 * this page's React state — same hardening reasoning as `submitDriverRating`.
 */
export async function completeTrip(job: JobRow): Promise<AuthResult> {
  return apiFetch(`/api/bookings/${job.id}/complete`, { method: "POST" });
}

/**
 * The display fields `lib/server/bookings.ts` snapshots when a driver
 * declines or cancels a job — once another driver later accepts that
 * booking, the original driver loses read access to the live row (same
 * open-or-own check as `fetchJob`), so their own history needs its own
 * copy rather than a join back to `bookings`.
 */
export type HistoryRow = {
  id: string;
  booking_id: string;
  reasons: string[];
  pickup_location: string;
  dropoff_location: string;
  cargo_description: string;
  vehicle_size: string;
  vehicle_category: string;
  scheduled_for: string | null;
  created_at: string;
};

/**
 * Records why the signed-in driver declined an open job — never touches
 * the booking itself, so it stays open for every other driver. See
 * supabase/016_job_declines.sql and 017_job_cancellations.sql (the
 * snapshot columns).
 */
export async function declineJob(job: JobRow, reasons: string[]): Promise<AuthResult> {
  return apiFetch(`/api/bookings/${job.id}/decline`, {
    method: "POST",
    body: JSON.stringify({ reasons }),
  });
}

/** The signed-in driver's own declined booking ids — used to filter them out of the available list. */
export async function fetchDeclinedJobIds(): Promise<AuthResult<string[]>> {
  return apiFetch<string[]>("/api/bookings/declined");
}

/**
 * Releases an already-accepted job back to the open pool — status back to
 * pending, driver_id cleared, so any driver can pick it up — rather than
 * ending the customer's request. Records why the same way a decline does.
 * See supabase/017_job_cancellations.sql.
 */
export async function cancelJob(job: JobRow, reasons: string[]): Promise<AuthResult> {
  return apiFetch(`/api/bookings/${job.id}/cancel`, {
    method: "POST",
    body: JSON.stringify({ reasons }),
  });
}

/** The signed-in driver's own declined jobs, most recent first. */
export async function fetchDeclineHistory(): Promise<AuthResult<HistoryRow[]>> {
  return apiFetch<HistoryRow[]>("/api/bookings/declined/history");
}

/** The signed-in driver's own cancelled jobs, most recent first. */
export async function fetchCancellationHistory(): Promise<AuthResult<HistoryRow[]>> {
  return apiFetch<HistoryRow[]>("/api/bookings/cancelled/history");
}

// ---------------------------------------------------------------------------
// Driver ratings
// ---------------------------------------------------------------------------

/**
 * Submitted by the customer once a booking is completed — one rating per
 * booking (see supabase/018_driver_ratings.sql). `driverId` is no longer a
 * caller-supplied argument: `lib/server/bookings.ts` derives it from the
 * booking row itself, since there's no RLS left to catch a forged value.
 */
export async function submitDriverRating(
  bookingId: string,
  stars: number,
  comment: string | null,
): Promise<AuthResult> {
  return apiFetch(`/api/bookings/${bookingId}/rating`, {
    method: "POST",
    body: JSON.stringify({ stars, comment: comment?.trim() || null }),
  });
}

/** Whether the signed-in customer has already rated this booking — so the form doesn't show twice. */
export async function fetchBookingRating(bookingId: string): Promise<AuthResult<{ stars: number } | null>> {
  return apiFetch<{ stars: number } | null>(`/api/bookings/${bookingId}/rating`);
}

export type RatingSummary = { average: number | null; count: number };

/** The signed-in driver's own average rating, computed from their own ratings. */
export async function fetchDriverRatingSummary(): Promise<AuthResult<RatingSummary>> {
  return apiFetch<RatingSummary>("/api/driver/rating-summary");
}

export type BookingContact = { first_name: string; last_name: string; phone: string };

/**
 * Whichever party is asking (customer or driver), the *other* party's
 * name/phone for this booking — replaces the two one-off `profiles`
 * lookups that used to live directly on the driver Jobs and customer
 * bookings pages (migration 015's cross-table "assigned party reads
 * matched profile" policies).
 */
export async function fetchBookingContact(bookingId: string): Promise<AuthResult<BookingContact | null>> {
  return apiFetch<BookingContact | null>(`/api/bookings/${bookingId}/contact`);
}

export type MatchedDriverVehicle = {
  vehicle_make: string;
  vehicle_model: string;
  vehicle_year: number;
  vehicle_color: string | null;
  vehicle_registration_no: string;
  vehicle_type: string;
};

/**
 * A matched customer's narrow peek at their driver's truck — make, model,
 * color, registration, type, nothing else. Replaces the
 * `get_matched_driver_vehicle` RPC (migration 021) with a plain join,
 * done server-side in `lib/server/bookings.ts`'s `fetchMatchedVehicle`.
 */
export async function fetchMatchedDriverVehicle(bookingId: string): Promise<AuthResult<MatchedDriverVehicle | null>> {
  return apiFetch<MatchedDriverVehicle | null>(`/api/bookings/${bookingId}/vehicle`);
}

// ---------------------------------------------------------------------------
// Live location (migration 028)
// ---------------------------------------------------------------------------

export type LocationPing = { lat: number; lng: number; recorded_at: string };

/** The assigned driver reporting their current position for a job that's
 * in progress — RLS (028) only allows this for that booking's own driver. */
export async function reportLocation(bookingId: string, lat: number, lng: number): Promise<AuthResult> {
  if (!authEnabled) return { ok: false, message: NOT_CONFIGURED };
  const supabase = getClient();
  if (!supabase) return { ok: false, message: NOT_CONFIGURED };

  const { error } = await supabase.from("booking_locations").insert({ booking_id: bookingId, lat, lng });
  if (error) {
    console.error("report location failed", error);
    return { ok: false, message: "Couldn't share your location. Please try again." };
  }
  return { ok: true, data: undefined };
}

/** The most recent ping for a booking, if any — the initial position shown
 * before any Realtime event arrives. */
export async function fetchLatestLocation(bookingId: string): Promise<AuthResult<LocationPing | null>> {
  if (!authEnabled) return { ok: false, message: NOT_CONFIGURED };
  const supabase = getClient();
  if (!supabase) return { ok: false, message: NOT_CONFIGURED };

  const { data, error } = await supabase
    .from("booking_locations")
    .select("lat, lng, recorded_at")
    .eq("booking_id", bookingId)
    .order("recorded_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    console.error("fetch latest location failed", error);
    return { ok: false, message: "Couldn't load the live position." };
  }
  return { ok: true, data: (data as LocationPing | null) ?? null };
}

/** Live new-ping updates for one booking, via Supabase Realtime (migration
 * 028 adds booking_locations to the supabase_realtime publication) — same
 * shape as lib/messages.ts's subscribeToMessages. */
export function subscribeToLocation(bookingId: string, onInsert: (ping: LocationPing) => void): () => void {
  const supabase = getClient();
  if (!supabase) return () => {};

  const channel = supabase
    .channel(`booking-location:${bookingId}`)
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "booking_locations", filter: `booking_id=eq.${bookingId}` },
      (payload) => onInsert(payload.new as LocationPing),
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

/** Strips the `data:image/...;base64,` prefix FileReader adds — the edge function wants raw base64. */
function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const commaIndex = result.indexOf(",");
      resolve(commaIndex === -1 ? result : result.slice(commaIndex + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error("FileReader failed"));
    reader.readAsDataURL(file);
  });
}
