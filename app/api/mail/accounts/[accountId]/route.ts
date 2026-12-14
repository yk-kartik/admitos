import { and, eq } from "drizzle-orm";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { getDatabase } from "@/db/client";
import { mailAccounts } from "@/db/schema";
import { decryptMailSecret } from "@/lib/mail-crypto";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";

export async function DELETE(request: Request, context: { params: Promise<{ accountId: string }> }) {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status !== "authenticated") return Response.json({ error: "Authentication required." }, { status: identity.status === "unavailable" ? 503 : 401 });
  const limit = await enforceRateLimit({ policy: "mutation", request, userId: identity.user.id });
  if (!limit.allowed) return rateLimitResponse(limit);
  const { accountId } = await context.params;
  const db = getDatabase();
  if (!db) return Response.json({ error: "Database unavailable." }, { status: 503 });
  const [account] = await db.select().from(mailAccounts).where(and(eq(mailAccounts.id, accountId), eq(mailAccounts.userId, identity.user.id))).limit(1);
  if (!account) return Response.json({ error: "Mailbox not found." }, { status: 404 });

  // Best-effort revoke at Google. Local deletion proceeds even if Google is unavailable.
  const encryptedToken = account.refreshTokenCiphertext ?? account.accessTokenCiphertext;
  try {
    const token = decryptMailSecret(encryptedToken);
    await fetch("https://oauth2.googleapis.com/revoke", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }),
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
  } catch {
    // Do not retain local mail data just because the provider revoke endpoint failed.
  }

  await db.delete(mailAccounts).where(and(eq(mailAccounts.id, accountId), eq(mailAccounts.userId, identity.user.id)));
  return Response.json({ disconnected: true });
}
