import { getOwnProfile } from "@/lib/server/profile";
import { handle } from "@/lib/server/http";

/** Backs `lib/auth.ts`'s `getSessionProfile()` — `data: null` covers both "signed out" and "signed in, no profile yet", same as the Supabase version this replaces. */
export async function GET() {
  return handle(async () => getOwnProfile());
}
