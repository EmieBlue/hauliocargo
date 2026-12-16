import { ApiError, requireProfile } from "@/lib/server/auth";
import { uploadToBlob } from "@/lib/server/blob";
import { handle } from "@/lib/server/http";
import { listDriverDocuments } from "@/lib/server/storage";

export async function GET(request: Request) {
  return handle(async () => {
    const profile = await requireProfile();
    const profileId = new URL(request.url).searchParams.get("profileId");
    if (!profileId) throw new ApiError(400, "Missing profileId.");
    return listDriverDocuments(profile, profileId);
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const profile = await requireProfile();
    const form = await request.formData();
    const file = form.get("file");
    const kind = form.get("kind");
    if (!(file instanceof File) || typeof kind !== "string" || !kind) {
      throw new ApiError(400, "Missing file or kind.");
    }

    const path = await uploadToBlob("driver-documents", profile.userId, kind, file);
    return path;
  });
}
