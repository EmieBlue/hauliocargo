import { ApiError, requireProfile } from "@/lib/server/auth";
import { handle } from "@/lib/server/http";
import { updateAvatarPath } from "@/lib/server/profile";

export async function POST(request: Request) {
  return handle(async () => {
    const profile = await requireProfile();
    const { path } = ((await request.json().catch(() => null)) as { path?: unknown } | null) ?? {};
    if (typeof path !== "string" || !path) throw new ApiError(400, "Missing path.");

    await updateAvatarPath(profile.userId, path);
    return null;
  });
}
