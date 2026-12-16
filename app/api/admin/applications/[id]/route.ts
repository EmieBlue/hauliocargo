import { fetchDriverApplication } from "@/lib/server/admin";
import { requireAdmin } from "@/lib/server/auth";
import { handle } from "@/lib/server/http";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    await requireAdmin();
    const { id } = await params;
    return fetchDriverApplication(id);
  });
}
