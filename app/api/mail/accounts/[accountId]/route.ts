import { and, eq } from "drizzle-orm";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { getDatabase } from "@/db/client";
import { mailAccounts } from "@/db/schema";

export async function DELETE(request: Request, context: { params: Promise<{ accountId: string }> }) {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status !== "authenticated") return Response.json({ error: "Authentication required." }, { status: identity.status === "unavailable" ? 503 : 401 });
  const { accountId } = await context.params;
  const db = getDatabase();
  if (!db) return Response.json({ error: "Database unavailable." }, { status: 503 });
  const result = await db.delete(mailAccounts).where(and(eq(mailAccounts.id, accountId), eq(mailAccounts.userId, identity.user.id))).returning({ id: mailAccounts.id });
  if (!result.length) return Response.json({ error: "Mailbox not found." }, { status: 404 });
  return Response.json({ disconnected: true });
}
