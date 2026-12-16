"use client";

import { apiFetch } from "./apiFetch";
import type { AuthResult } from "./auth";

/**
 * Signs any of the three private Vercel Blob buckets' pathnames
 * (avatars/driver-documents/cargo-photos) for a short-lived read —
 * `/api/storage/sign` runs the same ownership/matched-party checks the old
 * Supabase Storage RLS policies used to enforce. Shared by every page/
 * component that used to call Supabase's own `createSignedUrl` directly.
 */
export async function signStorageUrl(path: string): Promise<AuthResult<{ url: string }>> {
  return apiFetch(`/api/storage/sign?path=${encodeURIComponent(path)}`);
}

/**
 * Pathnames of a driver's uploaded documents — filtered server-side to
 * `vehicle-photo-*` only when the caller is a matched customer, same as the
 * old `driver-documents` bucket's `.list()` + RLS combination.
 */
export async function listDriverDocuments(profileId: string): Promise<AuthResult<string[]>> {
  return apiFetch(`/api/driver/documents?profileId=${encodeURIComponent(profileId)}`);
}
