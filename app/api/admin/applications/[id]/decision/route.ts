import { decideDriverApplication, type DriverDecision } from "@/lib/server/admin";
import { ApiError, requireAdmin } from "@/lib/server/auth";
import { handle } from "@/lib/server/http";

function parseDecisionBody(body: unknown): { decision: DriverDecision; reasons?: string[] } {
  const { decision, reasons } = (body as { decision?: unknown; reasons?: unknown } | null) ?? {};
  if (decision !== "verified" && decision !== "rejected") throw new ApiError(400, "Invalid decision.");
  if (reasons !== undefined && !(Array.isArray(reasons) && reasons.every((r) => typeof r === "string"))) {
    throw new ApiError(400, "Invalid reasons.");
  }
  return { decision, reasons: reasons as string[] | undefined };
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    await requireAdmin();
    const { id } = await params;
    const { decision, reasons } = parseDecisionBody(await request.json().catch(() => null));
    await decideDriverApplication(id, decision, reasons);
    return null;
  });
}
