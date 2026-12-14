import { auth, currentUser } from "@clerk/nextjs/server";
import { sql } from "@/lib/db";

type Role = "customer" | "driver" | "admin";

/**
 * Pure copy of `lib/auth.ts`'s `redirectPathFor`, not an import — that file
 * is `"use client"` and this is a Server Component reading `lib/db.ts`
 * (`server-only`), so the two can't share a module. Once real pages move
 * onto this foundation (a later phase), this logic gets one real home.
 */
function redirectPathFor(role: Role): string {
  if (role === "admin") return "/dashboard/admin";
  if (role === "customer") return "/dashboard/customer";
  return "/dashboard/driver";
}

/** Proof-slice landing page — see `sign-up/page.tsx`'s comment. */
export default async function NeonPocCompletePage() {
  const { userId } = await auth();

  if (!userId) {
    return (
      <main className="grid min-h-screen place-items-center bg-ink-950 p-8 text-fg">
        <p>
          Not signed in. <a href="/neon-poc/sign-up" className="underline">Sign up</a> or{" "}
          <a href="/neon-poc/sign-in" className="underline">sign in</a>.
        </p>
      </main>
    );
  }

  const existing = await sql`select role from public.profiles where id = ${userId}`;

  let role: Role;
  if (existing.length > 0) {
    role = existing[0].role as Role;
  } else {
    const user = await currentUser();
    role = "customer";
    await sql`
      insert into public.profiles (id, role, first_name, last_name, phone)
      values (${userId}, ${role}, ${user?.firstName ?? "Test"}, ${user?.lastName ?? "User"}, ${"0000000000"})
      on conflict (id) do nothing
    `;
  }

  return (
    <main className="grid min-h-screen place-items-center bg-ink-950 p-8 text-fg">
      <div className="max-w-md space-y-2 text-center">
        <h1 className="text-xl font-semibold">Neon + Clerk foundation: working</h1>
        <p>Clerk user id: <code>{userId}</code></p>
        <p>Profile role, read back from Neon: <code>{role}</code></p>
        <p>Would redirect to: <code>{redirectPathFor(role)}</code></p>
      </div>
    </main>
  );
}
