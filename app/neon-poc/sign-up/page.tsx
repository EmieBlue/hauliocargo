import { SignUp } from "@clerk/nextjs";

/**
 * Proves the Neon+Clerk foundation end to end (see the migration plan's
 * Phase 1) — not the real registration page. The actual customer/driver
 * registration forms stay on Supabase until their own later phase migrates
 * them; this route and its sibling `sign-in`/`complete` pages are additive
 * and don't touch anything those existing pages depend on.
 */
export default function NeonPocSignUpPage() {
  return (
    <div className="grid min-h-screen place-items-center bg-ink-950">
      <SignUp fallbackRedirectUrl="/neon-poc/complete" />
    </div>
  );
}
