import { SignUp } from "@clerk/nextjs";
import { AuthShell } from "@/components/auth/AuthShell";
import { ROUTES } from "@/lib/site";

/**
 * Second half of registration: credentials + inline email verification.
 * `CustomerRegisterForm`/`DriverRegisterForm` collect everything else first
 * and stash it in `sessionStorage` (see `lib/auth.ts`'s `PENDING_*_KEY`),
 * since `profiles` can't be written until this step grants a real session —
 * `/register/complete` reads it back and finishes the write.
 */
export default function RegisterAccountPage() {
  return (
    <AuthShell
      eyebrow="Register"
      title="Create Your Account"
      subtitle="Choose an email and password to finish setting up."
      backHref={ROUTES.register}
      formCard={false}
    >
      <SignUp fallbackRedirectUrl="/register/complete" signInUrl={ROUTES.signin} />
    </AuthShell>
  );
}
