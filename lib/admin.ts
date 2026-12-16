"use client";

import type { AuthResult, DriverStatus } from "./auth";
import { apiFetch } from "./apiFetch";
import { type BookingStatus, type JobRow } from "./bookings";

/**
 * Admin-only reads of driver applications and the one write path that
 * exists for them (approve/reject), plus admin-wide stats, customers, and
 * bookings. Every function here is a thin `fetch()` against `/api/admin/**`
 * (Neon-backed via `lib/server/admin.ts`), which calls `requireAdmin()`
 * before doing anything — this file no longer talks to Supabase at all.
 */

export type DriverApplicationRow = {
  id: string;
  profile_id: string;
  date_of_birth: string | null;
  license_number: string;
  vehicle_type: string;
  vehicle_make: string;
  vehicle_model: string;
  vehicle_year: number;
  vehicle_registration_no: string;
  vehicle_capacity: string;
  vehicle_color: string | null;
  status: DriverStatus;
  rejection_reasons: string[] | null;
  submitted_at: string;
  profiles: { first_name: string; last_name: string; phone: string; avatar_path: string | null } | null;
};

export async function fetchDriverApplications(status?: DriverStatus): Promise<AuthResult<DriverApplicationRow[]>> {
  const qs = status ? `?status=${status}` : "";
  return apiFetch<DriverApplicationRow[]>(`/api/admin/applications${qs}`);
}

export async function fetchDriverApplication(id: string): Promise<AuthResult<DriverApplicationRow | null>> {
  return apiFetch<DriverApplicationRow | null>(`/api/admin/applications/${id}`);
}

export type DriverDecision = "verified" | "rejected";

export async function decideDriverApplication(
  applicationId: string,
  decision: DriverDecision,
  reasons?: string[],
): Promise<AuthResult> {
  return apiFetch(`/api/admin/applications/${applicationId}/decision`, {
    method: "POST",
    body: JSON.stringify({ decision, reasons }),
  });
}

// ---------------------------------------------------------------------------
// Overview stats
// ---------------------------------------------------------------------------

export type AdminStats = {
  customerCount: number;
  verifiedDriverCount: number;
  bookingCount: number;
  pendingApplicationCount: number;
};

export async function fetchAdminStats(): Promise<AuthResult<AdminStats>> {
  return apiFetch<AdminStats>("/api/admin/stats");
}

// ---------------------------------------------------------------------------
// Customers
// ---------------------------------------------------------------------------

export type CustomerRow = {
  id: string;
  first_name: string;
  last_name: string;
  phone: string;
  city: string | null;
  area: string | null;
  created_at: string;
};

export type CustomerBookingSummary = {
  id: string;
  booking_type: string;
  pickup_location: string;
  dropoff_location: string;
  status: BookingStatus;
  estimated_price: number | null;
  created_at: string;
};

export type CustomerDetail = { profile: CustomerRow; bookings: CustomerBookingSummary[] };

export async function fetchCustomers(): Promise<AuthResult<CustomerRow[]>> {
  return apiFetch<CustomerRow[]>("/api/admin/customers");
}

export async function fetchCustomer(id: string): Promise<AuthResult<CustomerDetail | null>> {
  return apiFetch<CustomerDetail | null>(`/api/admin/customers/${id}`);
}

// ---------------------------------------------------------------------------
// Bookings (admin-wide)
// ---------------------------------------------------------------------------

type AdminBookingBase = JobRow & { created_at: string; booking_type: string };

export type AdminBookingRow = AdminBookingBase & {
  customer: { first_name: string; last_name: string; phone: string; avatar_path: string | null } | null;
  driver: { first_name: string; last_name: string; phone: string; avatar_path: string | null } | null;
};

export async function fetchAdminBookings(status?: BookingStatus): Promise<AuthResult<AdminBookingRow[]>> {
  const qs = status ? `?status=${status}` : "";
  return apiFetch<AdminBookingRow[]>(`/api/admin/bookings${qs}`);
}

export async function fetchAdminBooking(id: string): Promise<AuthResult<AdminBookingRow | null>> {
  return apiFetch<AdminBookingRow | null>(`/api/admin/bookings/${id}`);
}

export type BookingStatusEvent = { status: BookingStatus; created_at: string };

/** A booking's status history (migration 027) — when it moved from pending
 * to confirmed to in_progress to completed, not just what it is now. */
export async function fetchBookingTimeline(bookingId: string): Promise<AuthResult<BookingStatusEvent[]>> {
  return apiFetch<BookingStatusEvent[]>(`/api/admin/bookings/${bookingId}/timeline`);
}
