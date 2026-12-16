import "server-only";
import { auth } from "@clerk/nextjs/server";
import type { DriverApplicationFields, ProfileFields } from "@/lib/auth";
import { sql } from "@/lib/db";
import { ApiError, type Role } from "./auth";

/**
 * Backs `/api/profile/me` and the role-based post-auth redirect. Unlike
 * `requireProfile()` in `lib/server/auth.ts`, this returns `null` instead of
 * throwing — "signed in via Clerk, no `profiles` row yet" is an expected,
 * temporary state between a Clerk sign-up completing and
 * `/register/complete` finishing the write, not an error.
 */

export type DriverStatus = "pending" | "verified" | "rejected";
export type SessionProfile = { role: Role; driverStatus: DriverStatus | null; firstName: string; lastName: string };

export async function getOwnProfile(): Promise<SessionProfile | null> {
  const { userId } = await auth();
  if (!userId) return null;

  const rows = await sql`select role, first_name, last_name from public.profiles where id = ${userId}`;
  if (rows.length === 0) return null;

  const role = rows[0].role as Role;
  let driverStatus: DriverStatus | null = null;
  if (role === "driver") {
    const app = await sql`select status from public.driver_applications where profile_id = ${userId}`;
    driverStatus = (app[0]?.status as DriverStatus) ?? "pending";
  }
  return { role, driverStatus, firstName: rows[0].first_name as string, lastName: rows[0].last_name as string };
}

export function redirectPathFor(role: Role): string {
  if (role === "admin") return "/dashboard/admin";
  if (role === "customer") return "/dashboard/customer";
  return "/dashboard/driver";
}

export type CustomerProfileFields = {
  firstName: string;
  lastName: string;
  phone: string;
  city: string;
  area: string;
};

export type DriverProfileFields = {
  firstName: string;
  lastName: string;
  phone: string;
  dateOfBirth?: string | null;
  licenseNumber: string;
  vehicleType: string;
  vehicleMake: string;
  vehicleModel: string;
  vehicleYear: string;
  vehicleRegistrationNo: string;
  vehicleCapacity: string;
  vehicleColor: string;
};

/**
 * Writes the `profiles` row for a customer — called once, right after a
 * Clerk sign-up completes (see `app/register/complete`). `upsert` (not
 * insert), so a retry after a transient failure is safe.
 */
export async function completeCustomerProfile(userId: string, fields: CustomerProfileFields): Promise<void> {
  await sql`
    insert into public.profiles (id, role, first_name, last_name, phone, city, area)
    values (
      ${userId}, 'customer', ${fields.firstName.trim()}, ${fields.lastName.trim()},
      ${fields.phone.trim()}, ${fields.city.trim()}, ${fields.area.trim()}
    )
    on conflict (id) do update set
      first_name = excluded.first_name, last_name = excluded.last_name,
      phone = excluded.phone, city = excluded.city, area = excluded.area
  `;
}

/** Same reasoning as `completeCustomerProfile`, for the driver path — writes `profiles` + `driver_applications`. */
export async function completeDriverProfile(userId: string, fields: DriverProfileFields): Promise<void> {
  await sql`
    insert into public.profiles (id, role, first_name, last_name, phone)
    values (${userId}, 'driver', ${fields.firstName.trim()}, ${fields.lastName.trim()}, ${fields.phone.trim()})
    on conflict (id) do update set
      first_name = excluded.first_name, last_name = excluded.last_name, phone = excluded.phone
  `;

  await sql`
    insert into public.driver_applications (
      profile_id, date_of_birth, license_number, vehicle_type, vehicle_make,
      vehicle_model, vehicle_year, vehicle_registration_no, vehicle_capacity, vehicle_color
    ) values (
      ${userId}, ${fields.dateOfBirth || null}, ${fields.licenseNumber.trim()}, ${fields.vehicleType.trim()},
      ${fields.vehicleMake.trim()}, ${fields.vehicleModel.trim()}, ${Number(fields.vehicleYear)},
      ${fields.vehicleRegistrationNo.trim()}, ${fields.vehicleCapacity.trim()}, ${fields.vehicleColor.trim()}
    )
    on conflict (profile_id) do update set
      date_of_birth = excluded.date_of_birth, license_number = excluded.license_number,
      vehicle_type = excluded.vehicle_type, vehicle_make = excluded.vehicle_make,
      vehicle_model = excluded.vehicle_model, vehicle_year = excluded.vehicle_year,
      vehicle_registration_no = excluded.vehicle_registration_no,
      vehicle_capacity = excluded.vehicle_capacity, vehicle_color = excluded.vehicle_color
  `;
}

// ---------------------------------------------------------------------------
// Profile page + driver dashboard home — the pages' own remaining data
// ---------------------------------------------------------------------------

export type ProfileDetailRow = {
  first_name: string;
  last_name: string;
  phone: string;
  city: string | null;
  area: string | null;
  avatar_path: string | null;
};

export type DriverApplicationDetailRow = {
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
};

/**
 * Backs both `app/dashboard/profile/page.tsx` and `app/dashboard/driver/page.tsx`'s
 * own profile/application reads — the same two queries, shared once rather
 * than duplicated, since both pages read the exact same rows (just display a
 * different subset of the columns).
 */
export async function fetchProfileDetail(
  userId: string,
  role: Role,
): Promise<{ profile: ProfileDetailRow; application: DriverApplicationDetailRow | null }> {
  const profileRows = await sql`select first_name, last_name, phone, city, area, avatar_path from public.profiles where id = ${userId}`;
  if (profileRows.length === 0) throw new ApiError(404, "Profile not found.");

  let application: DriverApplicationDetailRow | null = null;
  if (role === "driver") {
    const appRows = await sql`
      select date_of_birth, license_number, vehicle_type, vehicle_make, vehicle_model, vehicle_year,
        vehicle_registration_no, vehicle_capacity, vehicle_color, status, rejection_reasons
      from public.driver_applications where profile_id = ${userId}
    `;
    application = (appRows[0] as DriverApplicationDetailRow) ?? null;
  }

  return { profile: profileRows[0] as ProfileDetailRow, application };
}

/** Backs `updateOwnProfile` — the signed-in user's own editable fields (never role). */
export async function updateProfileFields(userId: string, fields: ProfileFields): Promise<void> {
  const update: Record<string, string> = {
    first_name: fields.firstName.trim(),
    last_name: fields.lastName.trim(),
    phone: fields.phone.trim(),
  };
  if (fields.city !== undefined) update.city = fields.city.trim();
  if (fields.area !== undefined) update.area = fields.area.trim();

  await sql`
    update public.profiles set
      first_name = ${update.first_name}, last_name = ${update.last_name}, phone = ${update.phone},
      city = coalesce(${update.city ?? null}, city), area = coalesce(${update.area ?? null}, area)
    where id = ${userId}
  `;
}

/** Points the signed-in user's own `profiles.avatar_path` at a newly uploaded blob. */
export async function updateAvatarPath(userId: string, path: string): Promise<void> {
  await sql`update public.profiles set avatar_path = ${path} where id = ${userId}`;
}

/**
 * Backs `updateDriverApplication` — the signed-in driver's own vehicle/licence
 * fields, never `status` (that's admin-only, via `lib/server/admin.ts`).
 */
export async function updateDriverApplicationFields(userId: string, fields: DriverApplicationFields): Promise<void> {
  const rows = await sql`
    update public.driver_applications set
      date_of_birth = ${fields.dateOfBirth || null}, license_number = ${fields.licenseNumber.trim()},
      vehicle_type = ${fields.vehicleType.trim()}, vehicle_make = ${fields.vehicleMake.trim()},
      vehicle_model = ${fields.vehicleModel.trim()}, vehicle_year = ${Number(fields.vehicleYear)},
      vehicle_registration_no = ${fields.vehicleRegistrationNo.trim()}, vehicle_capacity = ${fields.vehicleCapacity.trim()},
      vehicle_color = ${fields.vehicleColor.trim()}
    where profile_id = ${userId}
    returning id
  `;
  if (rows.length === 0) {
    throw new ApiError(404, "We couldn't save that — your driver application couldn't be found. Please contact support.");
  }
}
