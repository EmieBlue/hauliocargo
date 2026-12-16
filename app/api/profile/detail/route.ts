import { requireProfile } from "@/lib/server/auth";
import { handle } from "@/lib/server/http";
import { fetchProfileDetail } from "@/lib/server/profile";

export async function GET() {
  return handle(async () => {
    const profile = await requireProfile();
    return fetchProfileDetail(profile.userId, profile.role);
  });
}
