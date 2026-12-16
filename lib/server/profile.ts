import "server-only";
import { auth } from "@clerk/nextjs/server";
import { sql } from "@/lib/db";
import type { Role } from "./auth";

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
