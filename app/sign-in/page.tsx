import { SignIn } from "@clerk/nextjs";
import { AuthShell } from "@/components/auth/AuthShell";
import { ROUTES } from "@/lib/site";

export default function SignInPage() {
  return (
    <AuthShell
      eyebrow="Sign In"
      title={
        <>
          <span className="text-brand">Welcome</span> Back
        </>
      }
      subtitle="Move what matters. Pick up where you left off."
      backHref={ROUTES.homePage}
      formCard={false}
    >
      <SignIn fallbackRedirectUrl="/post-auth" signUpUrl={ROUTES.register} />
    </AuthShell>
  );
}
