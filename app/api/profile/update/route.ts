import type { ProfileFields } from "@/lib/auth";
import { ApiError, requireProfile } from "@/lib/server/auth";
import { handle } from "@/lib/server/http";
import { updateProfileFields } from "@/lib/server/profile";

function parseBody(body: unknown): ProfileFields {
  const { firstName, lastName, phone, city, area } = (body as Partial<Record<keyof ProfileFields, unknown>> | null) ?? {};
  if (typeof firstName !== "string" || typeof lastName !== "string" || typeof phone !== "string") {
    throw new ApiError(400, "Missing required fields.");
  }
  if (city !== undefined && typeof city !== "string") throw new ApiError(400, "Invalid city.");
  if (area !== undefined && typeof area !== "string") throw new ApiError(400, "Invalid area.");
  return { firstName, lastName, phone, city, area };
}

export async function POST(request: Request) {
  return handle(async () => {
    const profile = await requireProfile();
    const fields = parseBody(await request.json().catch(() => null));
    await updateProfileFields(profile.userId, fields);
    return null;
  });
}
