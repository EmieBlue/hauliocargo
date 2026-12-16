import "server-only";
import type { DriverApplicationRow, AdminBookingRow, AdminStats, CustomerDetail, CustomerRow, BookingStatusEvent } from "@/lib/admin";
import type { DriverStatus } from "@/lib/auth";
import type { BookingStatus, JobRow } from "@/lib/bookings";
import { sql } from "@/lib/db";
import { JOB_COLUMNS_SQL } from "./bookings";

/**
 * Neon-backed port of `lib/admin.ts` (client-side, Supabase) — every
 * `public.is_admin()` RLS check that file relied on is now `requireAdmin()`
 * in the route handlers that call these functions, not duplicated here (same
 * division of responsibility as `lib/server/bookings.ts`).
 */

const APPLICATION_COLUMNS_SQL = `
  da.id, da.profile_id, da.date_of_birth, da.license_number, da.vehicle_type, da.vehicle_make,
  da.vehicle_model, da.vehicle_year, da.vehicle_registration_no, da.vehicle_capacity, da.vehicle_color,
  da.status, da.rejection_reasons, da.submitted_at,
  p.first_name as p_first_name, p.last_name as p_last_name, p.phone as p_phone, p.avatar_path as p_avatar_path
`;

type ApplicationJoinRow = {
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
  p_first_name: string | null;
  p_last_name: string | null;
  p_phone: string | null;
  p_avatar_path: string | null;
};

function toApplicationRow(row: ApplicationJoinRow): DriverApplicationRow {
  const { p_first_name, p_last_name, p_phone, p_avatar_path, ...rest } = row;
  return {
    ...rest,
    profiles:
      p_first_name !== null && p_last_name !== null && p_phone !== null
        ? { first_name: p_first_name, last_name: p_last_name, phone: p_phone, avatar_path: p_avatar_path }
        : null,
  };
}

export async function fetchDriverApplications(status?: DriverStatus): Promise<DriverApplicationRow[]> {
  const rows = status
    ? await sql`
        select ${sql.unsafe(APPLICATION_COLUMNS_SQL)} from public.driver_applications da
        left join public.profiles p on p.id = da.profile_id
        where da.status = ${status}
        order by da.submitted_at desc
      `
    : await sql`
        select ${sql.unsafe(APPLICATION_COLUMNS_SQL)} from public.driver_applications da
        left join public.profiles p on p.id = da.profile_id
        order by da.submitted_at desc
      `;
  return (rows as ApplicationJoinRow[]).map(toApplicationRow);
}

export async function fetchDriverApplication(id: string): Promise<DriverApplicationRow | null> {
  const rows = await sql`
    select ${sql.unsafe(APPLICATION_COLUMNS_SQL)} from public.driver_applications da
    left join public.profiles p on p.id = da.profile_id
    where da.id = ${id}
  `;
  const row = rows[0] as ApplicationJoinRow | undefined;
  return row ? toApplicationRow(row) : null;
}

export type DriverDecision = "verified" | "rejected";

/**
 * Replaces the `admin-driver-decision` Edge Function — its service-role
 * workaround existed only to get past migration 019's status-lock trigger,
 * which guarded against a direct *browser* session (RLS-fronted Postgres).
 * That trigger was deliberately dropped when the schema moved to Neon
 * (`neon/schema.sql`'s header comment); `requireAdmin()` in the route
 * calling this is now the only gate, same as every other write this round.
 */
export async function decideDriverApplication(applicationId: string, decision: DriverDecision, reasons?: string[]): Promise<void> {
  const rejectionReasons = decision === "rejected" && reasons && reasons.length > 0 ? reasons : null;
  await sql`
    update public.driver_applications
    set status = ${decision}, rejection_reasons = ${rejectionReasons}
    where id = ${applicationId}
  `;
}

// ---------------------------------------------------------------------------
// Overview stats
// ---------------------------------------------------------------------------

export async function fetchAdminStats(): Promise<AdminStats> {
  const [customers, verifiedDrivers, bookings, pendingApplications] = await Promise.all([
    sql`select count(*)::int as count from public.profiles where role = 'customer'`,
    sql`select count(*)::int as count from public.driver_applications where status = 'verified'`,
    sql`select count(*)::int as count from public.bookings`,
    sql`select count(*)::int as count from public.driver_applications where status = 'pending'`,
  ]);

  return {
    customerCount: customers[0].count as number,
    verifiedDriverCount: verifiedDrivers[0].count as number,
    bookingCount: bookings[0].count as number,
    pendingApplicationCount: pendingApplications[0].count as number,
  };
}

// ---------------------------------------------------------------------------
// Customers
// ---------------------------------------------------------------------------

const CUSTOMER_COLUMNS_SQL = "id, first_name, last_name, phone, city, area, created_at";

export async function fetchCustomers(): Promise<CustomerRow[]> {
  const rows = await sql`
    select ${sql.unsafe(CUSTOMER_COLUMNS_SQL)} from public.profiles
    where role = 'customer'
    order by created_at desc
  `;
  return rows as CustomerRow[];
}

export async function fetchCustomer(id: string): Promise<CustomerDetail | null> {
  const [profileRows, bookingRows] = await Promise.all([
    sql`select ${sql.unsafe(CUSTOMER_COLUMNS_SQL)} from public.profiles where id = ${id}`,
    sql`
      select id, booking_type, pickup_location, dropoff_location, status,
        estimated_price::float8 as estimated_price, created_at
      from public.bookings where customer_id = ${id} order by created_at desc
    `,
  ]);
  if (profileRows.length === 0) return null;

  return {
    profile: profileRows[0] as CustomerRow,
    bookings: bookingRows as CustomerDetail["bookings"],
  };
}

// ---------------------------------------------------------------------------
// Bookings (admin-wide)
// ---------------------------------------------------------------------------

type AdminBookingBase = JobRow & { created_at: string; booking_type: string };

const ADMIN_BOOKING_COLUMNS_SQL = `${JOB_COLUMNS_SQL}, created_at, booking_type`;

/**
 * Ported from `lib/admin.ts`'s own `withNames` — a second plain query +
 * client-side zip, same reasoning as the original (avoiding a join that'd
 * need aliasing to disambiguate `bookings`' two FKs into `profiles`), just
 * run server-side against Neon instead of through PostgREST.
 */
async function withNames(rows: AdminBookingBase[]): Promise<AdminBookingRow[]> {
  if (rows.length === 0) return [];

  const ids = [...new Set(rows.flatMap((r) => [r.customer_id, r.driver_id]).filter((v): v is string => Boolean(v)))];
  const profiles = await sql`select id, first_name, last_name, phone, avatar_path from public.profiles where id = any(${ids}::text[])`;
  const byId = new Map(profiles.map((p) => [p.id as string, p]));

  return rows.map((r) => ({
    ...r,
    customer: (byId.get(r.customer_id) as AdminBookingRow["customer"]) ?? null,
    driver: r.driver_id ? ((byId.get(r.driver_id) as AdminBookingRow["driver"]) ?? null) : null,
  }));
}

export async function fetchAdminBookings(status?: BookingStatus): Promise<AdminBookingRow[]> {
  const rows = status
    ? await sql`select ${sql.unsafe(ADMIN_BOOKING_COLUMNS_SQL)} from public.bookings where status = ${status} order by created_at desc`
    : await sql`select ${sql.unsafe(ADMIN_BOOKING_COLUMNS_SQL)} from public.bookings order by created_at desc`;
  return withNames(rows as AdminBookingBase[]);
}

export async function fetchAdminBooking(id: string): Promise<AdminBookingRow | null> {
  const rows = await sql`select ${sql.unsafe(ADMIN_BOOKING_COLUMNS_SQL)} from public.bookings where id = ${id}`;
  if (rows.length === 0) return null;
  const [row] = await withNames(rows as AdminBookingBase[]);
  return row;
}

/** A booking's status history (migration 027). */
export async function fetchBookingTimeline(bookingId: string): Promise<BookingStatusEvent[]> {
  const rows = await sql`
    select status, created_at from public.booking_status_events
    where booking_id = ${bookingId}
    order by created_at asc
  `;
  return rows as BookingStatusEvent[];
}
