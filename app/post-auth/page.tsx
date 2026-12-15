import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { getOwnProfile, redirectPathFor } from "@/lib/server/profile";

/**
 * Where both `<SignIn>` and `<SignUp>` send `fallbackRedirectUrl` — Clerk's
 * prebuilt components only support a fixed redirect target, not a dynamic
 * per-role one, so this page does the role lookup (against Neon, since
 * that's the source of truth, not Clerk's own user object) and redirects
 * from here instead.
 */
export default async function PostAuthPage() {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");

  const profile = await getOwnProfile();
  // Signed in via Clerk, but the `profiles` row hasn't been written yet —
  // happens between a fresh `<SignUp>` completing and `/register/complete`
  // finishing its write. Send them back through registration rather than
  // stranding them here.
  if (!profile) redirect("/register");

  redirect(redirectPathFor(profile.role));
}
