import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { getDatabase } from "@/db/client";
import { mailAccounts, mailDrafts, mailMessages, mailThreads } from "@/db/schema";
import { accessTokenForAccount } from "@/lib/mail-repository";
import { gmailApi } from "@/lib/google-mail";
import { decryptMailSecret, encryptMailSecret } from "@/lib/mail-crypto";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { chargeWorkspaceTokens, refundWorkspaceTokens } from "@/lib/workspace-credits";
import { encodeMimeSubject, sanitizeEmailAddress, sanitizeMessageId, sanitizeReferences } from "@/lib/mail-headers";

function emailAddress(value: string) {
  const match = value.match(/<([^>]+)>/);
  return sanitizeEmailAddress((match?.[1] ?? value).trim());
}
function encodeRaw(value: string) {
  return Buffer.from(value, "utf8").toString("base64url");
}

export async function POST(request: Request, context: { params: Promise<{ draftId: string }> }) {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status !== "authenticated") return Response.json({ error: "Authentication required." }, { status: identity.status === "unavailable" ? 503 : 401 });
  const limit = await enforceRateLimit({ policy: "mail_send", request, userId: identity.user.id });
  if (!limit.allowed) return rateLimitResponse(limit);
  const { draftId } = await context.params;
  const db = getDatabase();
  if (!db) return Response.json({ error: "Database unavailable." }, { status: 503 });
  const [row] = await db.select({ draft: mailDrafts, thread: mailThreads, account: mailAccounts })
    .from(mailDrafts).innerJoin(mailThreads, eq(mailDrafts.threadId, mailThreads.id))
    .innerJoin(mailAccounts, eq(mailThreads.accountId, mailAccounts.id))
    .where(and(eq(mailDrafts.id, draftId), eq(mailDrafts.userId, identity.user.id), eq(mailDrafts.status, "draft"), eq(mailAccounts.status, "connected"))).limit(1);
  if (!row) return Response.json({ error: "Draft not found." }, { status: 404 });
  const messages = await db.select().from(mailMessages).where(eq(mailMessages.threadId, row.thread.id)).orderBy(mailMessages.receivedAt);
  const latestInbound = [...messages].reverse().find((message) => message.direction === "inbound");
  const recipient = latestInbound ? emailAddress(latestInbound.fromAddress) : "";
  if (!recipient) return Response.json({ error: "Could not safely determine the university recipient from this conversation." }, { status: 400 });

  const chargeAttempt = randomUUID();
  const charge = await chargeWorkspaceTokens(
    identity.user.id, 1, `mail-send:${chargeAttempt}`, "Sent an email from AdmitOS Workforce",
  );
  if (!charge.charged) {
    return Response.json({ error: "Not enough Workspace credits to send this email.", requiredTokens: 1, availableTokens: charge.available }, { status: 402 });
  }

  let sent: { id: string; threadId: string };
  try {
    const token = await accessTokenForAccount(row.account);
    const providerThread = await gmailApi<{ messages?: { id: string; payload?: { headers?: { name: string; value: string }[] } }[] }>(token, `threads/${encodeURIComponent(row.thread.providerThreadId)}?format=metadata&metadataHeaders=Message-ID&metadataHeaders=References`);
    const latestProviderMessage = providerThread.messages?.[providerThread.messages.length - 1];
    const providerHeader = (name: string) => latestProviderMessage?.payload?.headers?.find((item) => item.name.toLowerCase() === name.toLowerCase())?.value;
    const messageIdHeader = sanitizeMessageId(providerHeader("Message-ID"));
    const referencesHeader = sanitizeReferences(providerHeader("References"));
    const draftBody = decryptMailSecret(row.draft.bodyText);
    const raw = [
      `To: ${recipient}`,
      `Subject: ${encodeMimeSubject(row.draft.subject)}`,
      ...(messageIdHeader ? [`In-Reply-To: ${messageIdHeader}`] : []),
      ...(messageIdHeader ? [`References: ${[referencesHeader, messageIdHeader].filter(Boolean).join(" ")}`] : []),
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=UTF-8",
      "Content-Transfer-Encoding: 8bit",
      "",
      draftBody,
    ].join("\r\n");
    sent = await gmailApi<{ id: string; threadId: string }>(token, "messages/send", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ raw: encodeRaw(raw), threadId: row.thread.providerThreadId }),
    });
  } catch {
    try {
      await refundWorkspaceTokens(identity.user.id, 1, `mail-send-refund:${chargeAttempt}`, "Refunded a failed email send");
    } catch {
      console.error("Workspace token refund failed after email send error.");
    }
    return Response.json({ error: "Gmail could not send this reply. The draft has been preserved and the Workspace token was refunded where possible." }, { status: 502 });
  }

  const draftBody = decryptMailSecret(row.draft.bodyText);
  await db.insert(mailMessages).values({
    id: randomUUID(), threadId: row.thread.id, providerMessageId: sent.id, direction: "outbound",
    fromAddress: row.account.email, toAddresses: [recipient], subject: row.draft.subject,
    bodyText: encryptMailSecret(draftBody), receivedAt: new Date(),
  }).onConflictDoNothing();
  await db.update(mailDrafts).set({ status: "sent", updatedAt: new Date() }).where(eq(mailDrafts.id, draftId));
  await db.update(mailThreads).set({ lastMessageAt: new Date(), updatedAt: new Date() }).where(eq(mailThreads.id, row.thread.id));
  return Response.json({ sent: true, recipient, tokensCharged: 1 });
}
