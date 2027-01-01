import { and, eq, inArray } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { getDatabase } from "@/db/client";
import { mailMessages, mailThreads } from "@/db/schema";
import { accessTokenForAccount, getOwnedMailAccount } from "@/lib/mail-repository";
import { gmailApi } from "@/lib/google-mail";
import { encryptMailSecret } from "@/lib/mail-crypto";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";

export const maxDuration = 60;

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

async function mapWithConcurrency<T, R>(items: T[], concurrency: number, mapper: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      results[index] = await mapper(items[index]!);
    }
  }));
  return results;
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
    const listedThreads = list.threads ?? [];
    const syncDeadline = Date.now() + 30_000;
    const fullThreads = await mapWithConcurrency(
      listedThreads,
      5,
      (item) => Date.now() >= syncDeadline
        ? Promise.resolve(null)
        : gmailApi<{ id: string; messages?: GmailMessage[] }>(token, `threads/${encodeURIComponent(item.id)}?format=full`),
    );
    const activeProviderThreadIds = listedThreads
      .filter((_, index) => fullThreads[index] !== null)
      .map((item) => item.id);
    const storedThreads = activeProviderThreadIds.length
      ? await db.select({ id: mailThreads.id, providerThreadId: mailThreads.providerThreadId })
        .from(mailThreads)
        .where(and(
          eq(mailThreads.accountId, account.id),
          inArray(mailThreads.providerThreadId, activeProviderThreadIds),
        ))
      : [];
    const storedThreadIds = storedThreads.map((thread) => thread.id);
    const storedMessages = storedThreadIds.length
      ? await db.select({ threadId: mailMessages.threadId, providerMessageId: mailMessages.providerMessageId })
        .from(mailMessages)
        .where(inArray(mailMessages.threadId, storedThreadIds))
      : [];
    const syncedIdsByThread = new Map<string, Set<string>>();
    for (const message of storedMessages) {
      const threadMessages = syncedIdsByThread.get(message.threadId) ?? new Set<string>();
      threadMessages.add(message.providerMessageId);
      syncedIdsByThread.set(message.threadId, threadMessages);
    }
    let imported = 0;
    for (const [threadIndex, item] of listedThreads.entries()) {
      const full = fullThreads[threadIndex];
      if (!full) continue;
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
      const syncedIds = syncedIdsByThread.get(thread.id) ?? new Set<string>();
      const newMessages = messages.filter((message) => !syncedIds.has(message.id));
      for (let offset = 0; offset < newMessages.length; offset += 100) {
        const batch = newMessages.slice(offset, offset + 100);
        const rows = batch.map((message) => {
          const h = message.payload?.headers;
          const from = header(h, "From");
          const to = header(h, "To").split(",").map((value) => value.trim()).filter(Boolean);
          return {
            id: randomUUID(), threadId: thread.id, providerMessageId: message.id,
            direction: message.labelIds?.includes("SENT") ? "outbound" : "inbound",
            fromAddress: from, toAddresses: to, subject: header(h, "Subject"),
            bodyText: encryptMailSecret(decodeBody(message.payload)), receivedAt: new Date(Number(message.internalDate ?? Date.now())),
          };
        });
        const inserted = await db.insert(mailMessages).values(rows).onConflictDoNothing().returning({ id: mailMessages.id });
        imported += inserted.length;
      }
    }
    return Response.json({ syncedThreads: fullThreads.filter(Boolean).length, importedMessages: imported });
  } catch {
    return Response.json({ error: "Gmail sync failed. Reconnect the mailbox if its authorization has expired." }, { status: 502 });
  }
}
