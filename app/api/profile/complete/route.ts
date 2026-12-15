import { auth } from "@clerk/nextjs/server";
import { ApiError } from "@/lib/server/auth";
import { completeCustomerProfile, completeDriverProfile } from "@/lib/server/profile";
import { handle } from "@/lib/server/http";

function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new ApiError(400, `Missing required field: ${field}`);
  }
  return value;
}

/**
 * Writes the `profiles` (+ `driver_applications`) row Clerk's sign-up itself
 * can't — called once, from `app/register/complete`, right after a Clerk
 * sign-up completes. Generalizes `/neon-poc/complete`'s logic (which
 * hardcodes `role: "customer"`) to both roles and real field values.
 */
export async function POST(request: Request) {
  return handle(async () => {
    const { userId } = await auth();
    if (!userId) throw new ApiError(401, "Please sign in again.");

    const body = await request.json();
    if (typeof body !== "object" || body === null) throw new ApiError(400, "Invalid request body.");
    const b = body as Record<string, unknown>;
    const f = (typeof b.fields === "object" && b.fields !== null ? b.fields : {}) as Record<string, unknown>;

    if (b.role === "customer") {
      await completeCustomerProfile(userId, {
        firstName: requireString(f.firstName, "firstName"),
        lastName: requireString(f.lastName, "lastName"),
        phone: requireString(f.phone, "phone"),
        city: requireString(f.city, "city"),
        area: requireString(f.area, "area"),
      });
      return { role: "customer" as const };
    }

    if (b.role === "driver") {
      await completeDriverProfile(userId, {
        firstName: requireString(f.firstName, "firstName"),
        lastName: requireString(f.lastName, "lastName"),
        phone: requireString(f.phone, "phone"),
        dateOfBirth: typeof f.dateOfBirth === "string" ? f.dateOfBirth : null,
        licenseNumber: requireString(f.licenseNumber, "licenseNumber"),
        vehicleType: requireString(f.vehicleType, "vehicleType"),
        vehicleMake: requireString(f.vehicleMake, "vehicleMake"),
        vehicleModel: requireString(f.vehicleModel, "vehicleModel"),
        vehicleYear: requireString(f.vehicleYear, "vehicleYear"),
        vehicleRegistrationNo: requireString(f.vehicleRegistrationNo, "vehicleRegistrationNo"),
        vehicleCapacity: requireString(f.vehicleCapacity, "vehicleCapacity"),
        vehicleColor: requireString(f.vehicleColor, "vehicleColor"),
      });
      return { role: "driver" as const };
    }

    throw new ApiError(400, "Invalid role.");
  });
}
