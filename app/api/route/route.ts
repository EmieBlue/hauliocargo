import { ApiError, requireProfile } from "@/lib/server/auth";
import { handle } from "@/lib/server/http";
import { calculateTruckRoute } from "@/lib/server/routing";

function isPoint(value: unknown): value is [number, number] {
  return Array.isArray(value) && value.length === 2 && typeof value[0] === "number" && typeof value[1] === "number";
}

export async function POST(request: Request) {
  return handle(async () => {
    await requireProfile();
    const body = await request.json().catch(() => null);
    const pickup = (body as { pickup?: unknown } | null)?.pickup;
    const dropoff = (body as { dropoff?: unknown } | null)?.dropoff;
    if (!isPoint(pickup) || !isPoint(dropoff)) throw new ApiError(400, "Missing pickup or dropoff.");

    return calculateTruckRoute(pickup, dropoff);
  });
}
