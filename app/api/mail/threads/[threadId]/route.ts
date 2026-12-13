import { getAuthenticatedIdentity } from "@/lib/auth";
import { getThreadWithMessages } from "@/lib/mail-repository";

export async function GET(request: Request, context: { params: Promise<{ threadId: string }> }) {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status !== "authenticated") return Response.json({ error: "Authentication required." }, { status: identity.status === "unavailable" ? 503 : 401 });
  const { threadId } = await context.params;
  const thread = await getThreadWithMessages(identity.user.id, threadId);
  if (!thread) return Response.json({ error: "Conversation not found." }, { status: 404 });
  return Response.json({ thread });
}
