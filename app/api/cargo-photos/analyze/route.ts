import { ApiError, requireProfile } from "@/lib/server/auth";
import { analyzeCargoImage } from "@/lib/server/cargoAnalysis";
import { handle } from "@/lib/server/http";

export async function POST(request: Request) {
  return handle(async () => {
    await requireProfile();
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new ApiError(400, "Missing file.");

    return analyzeCargoImage(file);
  });
}
