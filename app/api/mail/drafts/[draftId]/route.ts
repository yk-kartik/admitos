import { and, eq } from "drizzle-orm";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { getDatabase } from "@/db/client";
import { mailDrafts } from "@/db/schema";
import { decryptMailSecret, encryptMailSecret } from "@/lib/mail-crypto";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";

export async function PATCH(request: Request, context: { params: Promise<{ draftId: string }> }) {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status !== "authenticated") return Response.json({ error: "Authentication required." }, { status: identity.status === "unavailable" ? 503 : 401 });
  const limit = await enforceRateLimit({ policy: "mutation", request, userId: identity.user.id });
  if (!limit.allowed) return rateLimitResponse(limit);
  const { draftId } = await context.params;
  const body = await request.json().catch(() => null) as { subject?: string; bodyText?: string } | null;
  if (!body || typeof body.bodyText !== "string" || body.bodyText.length > 30000) return Response.json({ error: "A valid draft body is required." }, { status: 400 });
  const db = getDatabase();
  if (!db) return Response.json({ error: "Database unavailable." }, { status: 503 });
  const [draft] = await db.update(mailDrafts).set({ subject: (body.subject ?? "").slice(0, 500), bodyText: encryptMailSecret(body.bodyText), updatedAt: new Date() })
    .where(and(eq(mailDrafts.id, draftId), eq(mailDrafts.userId, identity.user.id), eq(mailDrafts.status, "draft"))).returning();
  if (!draft) return Response.json({ error: "Draft not found." }, { status: 404 });
  return Response.json({ draft: { ...draft, bodyText: decryptMailSecret(draft.bodyText) } });
}
