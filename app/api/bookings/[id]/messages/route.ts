import { ApiError, requireProfile } from "@/lib/server/auth";
import { fetchMessagesForViewer, sendMessageAsSender } from "@/lib/server/messages";
import { handle } from "@/lib/server/http";
import { triggerNewMessage } from "@/lib/server/pusher";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const profile = await requireProfile();
    const { id } = await params;
    return fetchMessagesForViewer(profile, id);
  });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const profile = await requireProfile();
    const { id } = await params;

    const body = (await request.json().catch(() => null)) as { body?: unknown } | null;
    if (typeof body?.body !== "string") throw new ApiError(400, "Missing message body.");

    const message = await sendMessageAsSender(profile, id, body.body);
    await triggerNewMessage(id, message);
    return message;
  });
}
