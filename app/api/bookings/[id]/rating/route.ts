import { ApiError, requireProfile } from "@/lib/server/auth";
import { fetchBookingRating, submitDriverRating } from "@/lib/server/bookings";
import { handle } from "@/lib/server/http";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const profile = await requireProfile();
    const { id } = await params;
    return fetchBookingRating(profile, id);
  });
}

function parseRatingBody(body: unknown): { stars: number; comment: string | null } {
  const { stars, comment } = (body as { stars?: unknown; comment?: unknown } | null) ?? {};
  if (typeof stars !== "number" || stars < 1 || stars > 5) {
    throw new ApiError(400, "Invalid rating.");
  }
  if (comment !== undefined && comment !== null && typeof comment !== "string") {
    throw new ApiError(400, "Invalid comment.");
  }
  return { stars, comment: (comment as string | null | undefined)?.trim() || null };
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const profile = await requireProfile();
    if (profile.role !== "customer") throw new ApiError(403, "Customer account required.");
    const { id } = await params;
    const { stars, comment } = parseRatingBody(await request.json().catch(() => null));

    await submitDriverRating(profile.userId, id, stars, comment);
    return null;
  });
}
