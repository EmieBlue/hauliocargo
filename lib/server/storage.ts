import "server-only";
import { sql } from "@/lib/db";
import { ApiError, type Profile } from "./auth";
import { listBlobPrefix, signBlobUrl, type StorageBucket } from "./blob";

/**
 * Vercel Blob has no RLS equivalent at all -- every check below is a direct
 * translation of the Supabase Storage policy it replaces (004, 006, 021, 022,
 * 023/024, 026), run here instead of inside the database.
 */

async function isMatchedCustomer(customerId: string, driverId: string): Promise<boolean> {
  const rows = await sql`select 1 from public.bookings where customer_id = ${customerId} and driver_id = ${driverId} limit 1`;
  return rows.length > 0;
}

function parseStoragePath(path: string): { bucket: StorageBucket; ownerId: string; filename: string } | null {
  const match = /^(avatars|driver-documents|cargo-photos)\/([^/]+)\/(.+)$/.exec(path);
  if (!match) return null;
  return { bucket: match[1] as StorageBucket, ownerId: match[2], filename: match[3] };
}

/** Mints a signed URL for any of the three buckets, after the same check its own RLS policy used to make. */
export async function signStorageUrl(profile: Profile, path: string): Promise<string> {
  const parsed = parseStoragePath(path);
  if (!parsed) throw new ApiError(400, "Invalid path.");
  const { bucket, ownerId, filename } = parsed;

  let allowed = profile.userId === ownerId;
  // No admin-read policy ever existed for cargo-photos (migration 006) -- not a regression to add one here.
  if (!allowed && bucket !== "cargo-photos") allowed = profile.role === "admin";
  if (!allowed && bucket === "avatars" && profile.role === "customer") {
    allowed = await isMatchedCustomer(profile.userId, ownerId);
  }
  if (!allowed && bucket === "driver-documents" && profile.role === "customer" && filename.startsWith("vehicle-photo-")) {
    allowed = await isMatchedCustomer(profile.userId, ownerId);
  }

  if (!allowed) throw new ApiError(403, "Not authorized for this file.");
  return signBlobUrl(path, 3600);
}

/**
 * Replaces migration 022's RLS-filtered `.list()` -- owner/admin see every
 * document, a matched customer sees only vehicle-photo-* (never the driver's
 * licence/registration/insurance), anyone else is rejected outright.
 */
export async function listDriverDocuments(profile: Profile, driverId: string): Promise<string[]> {
  const isOwner = profile.userId === driverId;
  const isAdmin = profile.role === "admin";
  const isMatched = !isOwner && !isAdmin && profile.role === "customer" && (await isMatchedCustomer(profile.userId, driverId));
  if (!isOwner && !isAdmin && !isMatched) throw new ApiError(403, "Not authorized.");

  const all = await listBlobPrefix(`driver-documents/${driverId}/`);
  return isMatched ? all.filter((p) => p.includes("/vehicle-photo-")) : all;
}
