import { randomUUID } from "node:crypto";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { getDatabase } from "@/db/client";
import { mailMessages, mailThreads } from "@/db/schema";
import { accessTokenForAccount, getOwnedMailAccount } from "@/lib/mail-repository";
import { gmailApi } from "@/lib/google-mail";
import { encryptMailSecret } from "@/lib/mail-crypto";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";

type GmailList = { threads?: { id: string; snippet?: string; historyId?: string }[] };
type GmailHeader = { name: string; value: string };
type GmailPart = { mimeType?: string; body?: { data?: string }; parts?: GmailPart[] };
type GmailMessage = { id: string; threadId: string; snippet?: string; internalDate?: string; labelIds?: string[]; payload?: { headers?: GmailHeader[]; mimeType?: string; body?: { data?: string }; parts?: GmailPart[] } };

function decodeMimePart(payload: GmailPart | undefined, mimeType: "text/plain" | "text/html"): string {
  if (!payload) return "";
  if (payload.mimeType === mimeType && payload.body?.data) {
    return Buffer.from(payload.body.data.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
  }
  for (const part of payload.parts ?? []) {
    const result = decodeMimePart(part, mimeType);
    if (result) return result;
  }
  return "";
}
function decodeBody(payload?: GmailPart): string {
  const plain = decodeMimePart(payload, "text/plain");
  if (plain) return plain;
  const html = decodeMimePart(payload, "text/html");
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<\/(p|div|br|li|tr|h[1-6])\s*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n[ \t]+/g, "\n")
    .trim();
}
function header(headers: GmailHeader[] | undefined, name: string) {
  return headers?.find((item) => item.name.toLowerCase() === name.toLowerCase())?.value ?? "";
}

export async function POST(request: Request) {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status !== "authenticated") return Response.json({ error: "Authentication required." }, { status: identity.status === "unavailable" ? 503 : 401 });
  const limit = await enforceRateLimit({ policy: "mail_sync", request, userId: identity.user.id });
  if (!limit.allowed) return rateLimitResponse(limit);
  const body = await request.json().catch(() => ({})) as { accountId?: string };
  const account = await getOwnedMailAccount(identity.user.id, body.accountId);
  if (!account) return Response.json({ error: "Connected Gmail account not found." }, { status: 404 });
  const db = getDatabase();
  if (!db) return Response.json({ error: "Database unavailable." }, { status: 503 });
  try {
    const token = await accessTokenForAccount(account);
    const list = await gmailApi<GmailList>(token, "threads?maxResults=30&labelIds=INBOX");
    let imported = 0;
    for (const item of list.threads ?? []) {
      const full = await gmailApi<{ id: string; messages?: GmailMessage[] }>(token, `threads/${encodeURIComponent(item.id)}?format=full`);
      const messages = full.messages ?? [];
      if (!messages.length) continue;
      const latest = messages[messages.length - 1];
      const headers = latest.payload?.headers;
      const subject = header(headers, "Subject") || "(no subject)";
      const participants = [...new Set(messages.flatMap((message) => {
        const h = message.payload?.headers;
        return [header(h, "From"), header(h, "To")].filter(Boolean);
      }))];
      const [thread] = await db.insert(mailThreads).values({
        id: randomUUID(), accountId: account.id, providerThreadId: item.id,
        subject, snippet: latest.snippet ?? item.snippet ?? "", participants,
        lastMessageAt: new Date(Number(latest.internalDate ?? Date.now())),
        category: "unclassified", isRead: !latest.labelIds?.includes("UNREAD"),
      }).onConflictDoUpdate({
        target: [mailThreads.accountId, mailThreads.providerThreadId],
        set: { subject, snippet: latest.snippet ?? item.snippet ?? "", participants, lastMessageAt: new Date(Number(latest.internalDate ?? Date.now())), isRead: !latest.labelIds?.includes("UNREAD"), updatedAt: new Date() },
      }).returning();
      for (const message of messages) {
        const h = message.payload?.headers;
        const from = header(h, "From");
        const to = header(h, "To").split(",").map((value) => value.trim()).filter(Boolean);
        await db.insert(mailMessages).values({
          id: randomUUID(), threadId: thread.id, providerMessageId: message.id,
          direction: message.labelIds?.includes("SENT") ? "outbound" : "inbound",
          fromAddress: from, toAddresses: to, subject: header(h, "Subject"),
          bodyText: encryptMailSecret(decodeBody(message.payload)), receivedAt: new Date(Number(message.internalDate ?? Date.now())),
        }).onConflictDoNothing();
        imported++;
      }
    }
    return Response.json({ syncedThreads: list.threads?.length ?? 0, importedMessages: imported });
  } catch {
    return Response.json({ error: "Gmail sync failed. Reconnect the mailbox if its authorization has expired." }, { status: 502 });
  }
}
