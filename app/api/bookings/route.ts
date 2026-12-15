import type { BookingFields, BookingType } from "@/lib/bookings";
import { ApiError, requireProfile } from "@/lib/server/auth";
import { createBooking } from "@/lib/server/bookings";
import { handle } from "@/lib/server/http";

const BOOKING_TYPES: BookingType[] = ["move", "send", "receive"];

function parseBody(body: unknown): { type: BookingType; fields: BookingFields } {
  if (typeof body !== "object" || body === null) throw new ApiError(400, "Invalid request body.");
  const b = body as Record<string, unknown>;

  const type = b.type;
  if (typeof type !== "string" || !BOOKING_TYPES.includes(type as BookingType)) {
    throw new ApiError(400, "Invalid booking type.");
  }

  const fields = b.fields;
  if (typeof fields !== "object" || fields === null) throw new ApiError(400, "Invalid booking fields.");
  const f = fields as Record<string, unknown>;

  for (const key of ["pickupLocation", "dropoffLocation", "cargoDescription", "vehicleCategory", "vehicleSize"]) {
    if (typeof f[key] !== "string" || (f[key] as string).trim() === "") {
      throw new ApiError(400, `Missing required field: ${key}`);
    }
  }

  return {
    type: type as BookingType,
    fields: f as unknown as BookingFields,
  };
}

export async function POST(request: Request) {
  return handle(async () => {
    const profile = await requireProfile();
    const { type, fields } = parseBody(await request.json());
    return createBooking(profile.userId, type, fields);
  });
}
