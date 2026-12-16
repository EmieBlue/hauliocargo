"use client";

import type { AuthError } from "@supabase/supabase-js";
import { authEnabled, getClient } from "./supabase";

/**
 * Sign-in, sign-up and forgot-password now go through Clerk (see
 * app/sign-in, app/register/**) — this file is what's left: reading the
 * signed-in user's role back from Neon (`getSessionProfile`, via
 * `/api/profile/me`), and the profile-editing features (change password,
 * avatar, driver application edits, document re-upload) that still call
 * Supabase directly from the browser and haven't moved yet.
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

const NOT_CONFIGURED = "Sign-in is not available yet. Please check back shortly.";

/**
 * Supabase's own error strings, translated to the exact friendly copy the
 * brief specifies. Deliberately over-matches ("includes") rather than exact
 * string comparison — Supabase's wording has shifted slightly across
 * supabase-js versions before, and a near-miss should still land the right
 * message rather than fall through to the generic one.
 */
function friendlyAuthError(error: AuthError | Error | unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const msg = raw.toLowerCase();

  if (msg.includes("invalid login credentials")) {
    return "The email/phone number or password is incorrect.";
  }
  if (msg.includes("already registered") || msg.includes("already exists")) {
    return "An account with this email or phone number already exists.";
  }
  if (msg.includes("expired")) {
    return "This verification code has expired. Please request a new one.";
  }
  if (
    msg.includes("token") &&
    (msg.includes("invalid") || msg.includes("otp"))
  ) {
    return "That verification code is incorrect. Please try again.";
  }
  if (msg.includes("rate limit") || msg.includes("too many")) {
    return "Too many attempts. Please wait a moment before trying again.";
  }
  if (
    msg.includes("failed to fetch") ||
    msg.includes("network") ||
    msg.includes("load failed")
  ) {
    return "We couldn't connect right now. Please check your connection and try again.";
  }
  if (msg.includes("password") && msg.includes("least")) {
    return "Password must meet all the requirements listed below.";
  }

  // Never surface a raw Supabase/Postgres message — log it for diagnosis,
  // show something a visitor can actually act on.
  console.error("auth error", raw);
  return "Something went wrong on our end. Please try again.";
}

function client() {
  const c = getClient();
  if (!c) throw new Error(NOT_CONFIGURED);
  return c;
}

// ---------------------------------------------------------------------------
// Registration (driver documents only — credentials + profiles/
// driver_applications now go through Clerk + /api/profile/complete, see
// app/register/**)
// ---------------------------------------------------------------------------

/**
 * Uploads one driver document/photo to the private `driver-documents` bucket,
 * under a path prefixed with the signed-in user's own id — the storage
 * policy only allows a user to write inside their own prefix.
 */
export async function uploadDriverDocument(
  userId: string,
  kind: string,
  file: File,
): Promise<AuthResult<string>> {
  if (!authEnabled) return { ok: false, message: NOT_CONFIGURED };
  const supabase = client();

  const path = `${userId}/${kind}-${Date.now()}-${file.name}`;
  const { error } = await supabase.storage.from("driver-documents").upload(path, file, {
    upsert: false,
  });
  if (error) return { ok: false, message: friendlyAuthError(error) };

  return { ok: true, data: path };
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
 * instead. Already covered by that table's existing "update own profile"
 * policy (migration 002), no new RLS needed.
 */
export async function updateOwnProfile(fields: ProfileFields): Promise<AuthResult> {
  if (!authEnabled) return { ok: false, message: NOT_CONFIGURED };
  const supabase = client();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: friendlyAuthError(new Error("no user")) };

  const update: Record<string, string> = {
    first_name: fields.firstName.trim(),
    last_name: fields.lastName.trim(),
    phone: fields.phone.trim(),
  };
  if (fields.city !== undefined) update.city = fields.city.trim();
  if (fields.area !== undefined) update.area = fields.area.trim();

  const { error } = await supabase.from("profiles").update(update).eq("id", user.id);
  if (error) return { ok: false, message: friendlyAuthError(error) };

  return { ok: true, data: undefined };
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
 * `status`, which supabase/019_driver_applications_self_edit.sql's own
 * trigger silently protects regardless of what this sends, the same
 * self-approval protection `driver_applications` has had since it was
 * first created.
 */
export async function updateDriverApplication(fields: DriverApplicationFields): Promise<AuthResult> {
  if (!authEnabled) return { ok: false, message: NOT_CONFIGURED };
  const supabase = client();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: friendlyAuthError(new Error("no user")) };

  // `.select("id")` here isn't for display — it's how a silent "0 rows
  // matched" update gets caught. Postgres RLS filters non-matching rows out
  // before the UPDATE ever sees them, so a USING-clause mismatch returns
  // success with no error and nothing written; checking the returned rows
  // is the only way to tell that apart from a real save.
  const { data, error } = await supabase
    .from("driver_applications")
    .update({
      date_of_birth: fields.dateOfBirth || null,
      license_number: fields.licenseNumber.trim(),
      vehicle_type: fields.vehicleType.trim(),
      vehicle_make: fields.vehicleMake.trim(),
      vehicle_model: fields.vehicleModel.trim(),
      vehicle_year: Number(fields.vehicleYear),
      vehicle_registration_no: fields.vehicleRegistrationNo.trim(),
      vehicle_capacity: fields.vehicleCapacity.trim(),
      vehicle_color: fields.vehicleColor.trim(),
    })
    .eq("profile_id", user.id)
    .select("id");
  if (error) return { ok: false, message: friendlyAuthError(error) };
  if (!data || data.length === 0) {
    return {
      ok: false,
      message: "We couldn't save that — your driver application couldn't be found. Please contact support.",
    };
  }

  return { ok: true, data: undefined };
}

/**
 * Uploads a profile photo to the private `avatars` bucket, under a path
 * prefixed with the signed-in user's own id (migration 021's storage
 * policy only allows writing inside your own prefix) — same shape as
 * `uploadDriverDocument`, just a separate bucket since this one also
 * grants a narrow read exception to a matched customer.
 */
export async function uploadAvatar(userId: string, file: File): Promise<AuthResult<string>> {
  if (!authEnabled) return { ok: false, message: NOT_CONFIGURED };
  const supabase = client();

  const path = `${userId}/avatar-${Date.now()}-${file.name}`;
  const { error } = await supabase.storage.from("avatars").upload(path, file, {
    upsert: false,
  });
  if (error) return { ok: false, message: friendlyAuthError(error) };

  return { ok: true, data: path };
}

/** Points the signed-in user's own `profiles.avatar_path` at a newly uploaded photo. */
export async function updateAvatarPath(path: string): Promise<AuthResult> {
  if (!authEnabled) return { ok: false, message: NOT_CONFIGURED };
  const supabase = client();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: friendlyAuthError(new Error("no user")) };

  const { error } = await supabase.from("profiles").update({ avatar_path: path }).eq("id", user.id);
  if (error) return { ok: false, message: friendlyAuthError(error) };

  return { ok: true, data: undefined };
}

// ---------------------------------------------------------------------------
// Password change (profile page only — sign-in/out and forgot-password now
// go through Clerk, see app/sign-in, ProfileMenu.tsx)
// ---------------------------------------------------------------------------

/** Called from the profile page's own change-password form. */
export async function updatePassword(newPassword: string): Promise<AuthResult> {
  if (!authEnabled) return { ok: false, message: NOT_CONFIGURED };
  const supabase = client();

  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) return { ok: false, message: friendlyAuthError(error) };

  return { ok: true, data: undefined };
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
