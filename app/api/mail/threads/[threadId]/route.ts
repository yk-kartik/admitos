import { getAuthenticatedIdentity } from "@/lib/auth";
import { getThreadWithMessages } from "@/lib/mail-repository";
import { chargeWorkspaceMessageReads } from "@/lib/workspace-credits";

export async function GET(request: Request, context: { params: Promise<{ threadId: string }> }) {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status !== "authenticated") return Response.json({ error: "Authentication required." }, { status: identity.status === "unavailable" ? 503 : 401 });
  const { threadId } = await context.params;
  const thread = await getThreadWithMessages(identity.user.id, threadId);
  if (!thread) return Response.json({ error: "Conversation not found." }, { status: 404 });
  try {
    const charge = await chargeWorkspaceMessageReads(identity.user.id, thread.messages.filter((message) => message.direction === "inbound").map((message) => message.id));
    if (!charge.charged) {
      return Response.json({
        error: "Not enough Workspace credits to read this conversation.",
        requiredTokens: charge.required,
        availableTokens: charge.available,
      }, { status: 402 });
    }
    return Response.json({ thread });
  } catch {
    return Response.json({ error: "Workspace credits could not be checked. Please try again." }, { status: 503 });
  }
}
