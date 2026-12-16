import { ApiError, requireProfile } from "@/lib/server/auth";
import { handle } from "@/lib/server/http";
import { signStorageUrl } from "@/lib/server/storage";

export async function GET(request: Request) {
  return handle(async () => {
    const profile = await requireProfile();
    const path = new URL(request.url).searchParams.get("path");
    if (!path) throw new ApiError(400, "Missing path.");
    const url = await signStorageUrl(profile, path);
    return { url };
  });
}
