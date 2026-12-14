import { SignIn } from "@clerk/nextjs";

/** Proof-slice sibling of `sign-up` — see that page's comment. */
export default function NeonPocSignInPage() {
  return (
    <div className="grid min-h-screen place-items-center bg-ink-950">
      <SignIn fallbackRedirectUrl="/neon-poc/complete" />
    </div>
  );
}
