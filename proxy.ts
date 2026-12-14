import { clerkMiddleware } from "@clerk/nextjs/server";

/**
 * Required for Clerk's `auth()`/`currentUser()` server helpers to work at
 * all — with no `.protect()` calls, every route stays public, same as
 * today. Route protection is a later phase's concern, once real pages move
 * off Supabase Auth onto this.
 */
export default clerkMiddleware();

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
