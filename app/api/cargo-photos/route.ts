import { ApiError, requireProfile } from "@/lib/server/auth";
import { uploadToBlob } from "@/lib/server/blob";
import { handle } from "@/lib/server/http";

export async function POST(request: Request) {
  return handle(async () => {
    const profile = await requireProfile();
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new ApiError(400, "Missing file.");

    const path = await uploadToBlob("cargo-photos", profile.userId, "photo", file);
    return path;
  });
}
