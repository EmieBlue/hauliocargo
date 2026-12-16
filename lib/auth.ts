"use client";

import { apiFetch } from "./apiFetch";

/**
 * Sign-in, sign-up and forgot-password now go through Clerk (see
 * app/sign-in, app/register/**) — this file is what's left: reading the
 * signed-in user's role back from Neon (`getSessionProfile`, via
 * `/api/profile/me`), and the profile-editing features (avatar, driver
 * application edits, document re-upload) backed by the new Neon/Vercel Blob
 * routes. Password change moved out of this file entirely — see
 * `PasswordCard` in app/dashboard/profile/page.tsx, which needs Clerk's
 * `useUser()`/`useReverification()` hooks and so can't live in a plain
 * exported function here.
 */

export type Role = "customer" | "driver" | "admin";
export type DriverStatus = "pending" | "verified" | "rejected";

/**
 * sessionStorage key `CustomerRegisterForm` stashes profile fields under,
 * and `/register/complete` reads them back from once Clerk's `<SignUp>` has
 * granted a session. Shared constant so the two sides can't drift apart on
 * the key name.
 */
export const PENDING_CUSTOMER_PROFILE_KEY = "haulio:pending-customer-profile";

/** Same role as `PENDING_CUSTOMER_PROFILE_KEY`, for the driver signup path. */
export const PENDING_DRIVER_PROFILE_KEY = "haulio:pending-driver-profile";

export type AuthResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; message: string };

// ---------------------------------------------------------------------------
// Registration (driver documents only — credentials + profiles/
// driver_applications now go through Clerk + /api/profile/complete, see
// app/register/**)
// ---------------------------------------------------------------------------

/**
 * Uploads one driver document/photo to the private `driver-documents` bucket
 * (Vercel Blob), under a path prefixed with the signed-in user's own id —
 * `/api/driver/documents` only ever writes inside the caller's own prefix.
 */
export async function uploadDriverDocument(
  userId: string,
  kind: string,
  file: File,
): Promise<AuthResult<string>> {
  const form = new FormData();
  form.append("file", file);
  form.append("kind", kind);
  const res = await fetch("/api/driver/documents", { method: "POST", body: form });
  return (await res.json()) as AuthResult<string>;
}

// ---------------------------------------------------------------------------
// Profile editing
// ---------------------------------------------------------------------------

export type ProfileFields = {
  firstName: string;
  lastName: string;
  phone: string;
  /** Customer-only — omitted entirely for a driver's own profile edit. */
  city?: string;
  area?: string;
};

/**
 * Updates the signed-in user's own `profiles` row — the same table
 * `/api/profile/complete` writes at signup, just from the Profile page
 * instead. `/api/profile/update` derives the user id from the Clerk session
 * server-side, never from the client.
 */
export async function updateOwnProfile(fields: ProfileFields): Promise<AuthResult> {
  return apiFetch("/api/profile/update", {
    method: "POST",
    body: JSON.stringify(fields),
  });
}

export type DriverApplicationFields = {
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
 * Updates the signed-in driver's own vehicle/licence details — never
 * `status`, which `/api/driver/application` never even accepts as a field,
 * the same self-approval protection `driver_applications` has had since it
 * was first created (supabase/019_driver_applications_self_edit.sql).
 */
export async function updateDriverApplication(fields: DriverApplicationFields): Promise<AuthResult> {
  return apiFetch("/api/driver/application", {
    method: "POST",
    body: JSON.stringify(fields),
  });
}

/**
 * Uploads a profile photo to the private `avatars` bucket (Vercel Blob),
 * under a path prefixed with the signed-in user's own id — `/api/avatar`
 * only ever writes inside the caller's own prefix. Same shape as
 * `uploadDriverDocument`, just a separate bucket since this one also
 * grants a narrow read exception to a matched customer.
 */
export async function uploadAvatar(userId: string, file: File): Promise<AuthResult<string>> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch("/api/avatar", { method: "POST", body: form });
  return (await res.json()) as AuthResult<string>;
}

/** Points the signed-in user's own `profiles.avatar_path` at a newly uploaded photo. */
export async function updateAvatarPath(path: string): Promise<AuthResult> {
  return apiFetch("/api/profile/avatar", {
    method: "POST",
    body: JSON.stringify({ path }),
  });
}

/**
 * The signed-in user's own profile + (for a driver) driver_applications
 * row — one shared query backing both the driver dashboard's home page and
 * the Profile page, which each used to run their own near-identical direct
 * Supabase query for this.
 */
export type ProfileDetail = {
  first_name: string;
  last_name: string;
  phone: string;
  city: string | null;
  area: string | null;
  avatar_path: string | null;
};

export type DriverApplicationDetail = {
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

export async function fetchProfileDetail(): Promise<
  AuthResult<{ profile: ProfileDetail; application: DriverApplicationDetail | null }>
> {
  return apiFetch("/api/profile/detail");
}

// ---------------------------------------------------------------------------
// Session + role-based redirect
// ---------------------------------------------------------------------------

export type SessionProfile = {
  role: Role;
  driverStatus: DriverStatus | null;
  firstName: string;
  lastName: string;
};

/**
 * Reads the signed-in user's role (and, for drivers, their application
 * status) back from Neon via `/api/profile/me` — that route reads Clerk's
 * session server-side and looks up the matching `profiles` row, since
 * Clerk's own user object doesn't carry HaulioCargo's role/application data.
 * `null` covers both "signed out" and "signed in, no profile row yet".
 */
export async function getSessionProfile(): Promise<SessionProfile | null> {
  const res = await fetch("/api/profile/me");
  if (!res.ok) return null;

  const body = await res.json();
  if (!body.ok || !body.data) return null;

  return body.data as SessionProfile;
}

/**
 * Where a signed-in visitor belongs. Client-side only this round (see
 * next.config.ts / the deploy-approach note in the plan) — real for
 * placeholder destinations with no sensitive data behind them, not a
 * substitute for server-enforced route protection once real dashboards
 * exist.
 */
export function redirectPathFor(profile: SessionProfile): string {
  if (profile.role === "admin") return "/dashboard/admin";
  if (profile.role === "customer") return "/dashboard/customer";

  // driver
  if (profile.driverStatus === "verified") return "/dashboard/driver";
  return "/dashboard/driver"; // the driver dashboard itself renders the pending/rejected state
}
