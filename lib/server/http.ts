import "server-only";
import { NextResponse } from "next/server";
import { ApiError } from "./auth";

/**
 * Every route under `app/api/bookings/**` is a one-liner calling this —
 * keeps the `{ok:true,data} | {ok:false,message}` shape identical to the
 * frontend's existing `AuthResult` type (see `lib/auth.ts`), so wiring real
 * pages to these routes later is close to a drop-in swap.
 */
export async function handle<T>(fn: () => Promise<T>): Promise<NextResponse> {
  try {
    const data = await fn();
    return NextResponse.json({ ok: true, data });
  } catch (err) {
    if (err instanceof ApiError) {
      return NextResponse.json({ ok: false, message: err.message }, { status: err.status });
    }
    console.error(err);
    return NextResponse.json(
      { ok: false, message: "Something went wrong. Please try again." },
      { status: 500 },
    );
  }
}
