import "server-only";
import { issueSignedToken, list, presignUrl, put } from "@vercel/blob";

/**
 * Thin wrappers around `@vercel/blob` with this app's path convention baked
 * in (`<bucket>/<userId>/<filenamePart>-<timestamp>-<original name>`, mirroring
 * the Supabase Storage paths this replaces) — callers never touch `@vercel/blob`
 * directly, same shape as `lib/server/pusher.ts` wrapping the `pusher` SDK.
 */

export type StorageBucket = "avatars" | "driver-documents" | "cargo-photos";

export async function uploadToBlob(bucket: StorageBucket, userId: string, filenamePart: string, file: File): Promise<string> {
  const pathname = `${bucket}/${userId}/${filenamePart}-${Date.now()}-${file.name}`;
  const blob = await put(pathname, file, { access: "private" });
  return blob.pathname;
}

/** Vercel Signed URLs: a scoped delegation token, then a concrete presigned GET URL from it. */
export async function signBlobUrl(pathname: string, ttlSeconds: number): Promise<string> {
  const validUntil = Date.now() + ttlSeconds * 1000;
  const token = await issueSignedToken({ pathname, operations: ["get"], validUntil });
  const { presignedUrl } = await presignUrl(token, { operation: "get", pathname, access: "private", validUntil });
  return presignedUrl;
}

export async function listBlobPrefix(prefix: string): Promise<string[]> {
  const { blobs } = await list({ prefix });
  return blobs.map((b) => b.pathname);
}
