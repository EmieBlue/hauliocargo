import type { DriverApplicationFields } from "@/lib/auth";
import { ApiError, requireProfile } from "@/lib/server/auth";
import { handle } from "@/lib/server/http";
import { updateDriverApplicationFields } from "@/lib/server/profile";

function parseBody(body: unknown): DriverApplicationFields {
  const fields = (body as Partial<Record<keyof DriverApplicationFields, unknown>> | null) ?? {};
  const {
    dateOfBirth,
    licenseNumber,
    vehicleType,
    vehicleMake,
    vehicleModel,
    vehicleYear,
    vehicleRegistrationNo,
    vehicleCapacity,
    vehicleColor,
  } = fields;

  if (
    typeof licenseNumber !== "string" ||
    typeof vehicleType !== "string" ||
    typeof vehicleMake !== "string" ||
    typeof vehicleModel !== "string" ||
    typeof vehicleYear !== "string" ||
    typeof vehicleRegistrationNo !== "string" ||
    typeof vehicleCapacity !== "string" ||
    typeof vehicleColor !== "string"
  ) {
    throw new ApiError(400, "Missing required fields.");
  }
  if (dateOfBirth !== undefined && dateOfBirth !== null && typeof dateOfBirth !== "string") {
    throw new ApiError(400, "Invalid date of birth.");
  }

  return {
    dateOfBirth: dateOfBirth as string | null | undefined,
    licenseNumber,
    vehicleType,
    vehicleMake,
    vehicleModel,
    vehicleYear,
    vehicleRegistrationNo,
    vehicleCapacity,
    vehicleColor,
  };
}

export async function POST(request: Request) {
  return handle(async () => {
    const profile = await requireProfile();
    const fields = parseBody(await request.json().catch(() => null));
    await updateDriverApplicationFields(profile.userId, fields);
    return null;
  });
}
