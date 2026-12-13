import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { getDatabase } from "@/db/client";
import { mailAccounts, mailDrafts, mailMessages, mailThreads } from "@/db/schema";
import { gmailAccessToken } from "@/lib/google-mail";
import { decryptMailSecret, encryptMailSecret } from "@/lib/mail-crypto";

export async function getOwnedMailAccount(userId: string, accountId?: string) {
  const db = getDatabase();
  if (!db) throw new Error("Database is not configured.");
  const [account] = await db.select().from(mailAccounts).where(and(
    eq(mailAccounts.userId, userId),
    eq(mailAccounts.status, "connected"),
    ...(accountId ? [eq(mailAccounts.id, accountId)] : []),
  )).limit(1);
  return account ?? null;
}

export async function accessTokenForAccount(account: NonNullable<Awaited<ReturnType<typeof getOwnedMailAccount>>>) {
  const db = getDatabase();
  if (!db) throw new Error("Database is not configured.");
  return gmailAccessToken(account, async ({ accessToken, expiresAt }) => {
    await db.update(mailAccounts).set({ accessTokenCiphertext: accessToken, tokenExpiresAt: expiresAt, updatedAt: new Date() }).where(eq(mailAccounts.id, account.id));
  });
}

export async function listThreads(userId: string, accountId: string) {
  const db = getDatabase();
  if (!db) throw new Error("Database is not configured.");
  const [account] = await db.select({ id: mailAccounts.id }).from(mailAccounts).where(and(eq(mailAccounts.id, accountId), eq(mailAccounts.userId, userId))).limit(1);
  if (!account) return null;
  const rows = await db.select().from(mailThreads).where(eq(mailThreads.accountId, accountId)).orderBy(desc(mailThreads.lastMessageAt)).limit(100);
  return rows;
}

export async function getThreadWithMessages(userId: string, threadId: string) {
  const db = getDatabase();
  if (!db) throw new Error("Database is not configured.");
  const [thread] = await db.select({ thread: mailThreads, account: mailAccounts })
    .from(mailThreads)
    .innerJoin(mailAccounts, eq(mailThreads.accountId, mailAccounts.id))
    .where(and(eq(mailThreads.id, threadId), eq(mailAccounts.userId, userId)))
    .limit(1);
  if (!thread) return null;
  const storedMessages = await db.select().from(mailMessages).where(eq(mailMessages.threadId, threadId)).orderBy(mailMessages.receivedAt);
  const messages = storedMessages.map((message) => ({ ...message, bodyText: message.bodyText ? decryptMailSecret(message.bodyText) : "" }));
  return { ...thread.thread, accountId: thread.account.id, messages };
}

export async function saveDraft(userId: string, threadId: string, subject: string, bodyText: string) {
  const db = getDatabase();
  if (!db) throw new Error("Database is not configured.");
  const [owned] = await db.select({ id: mailThreads.id })
    .from(mailThreads).innerJoin(mailAccounts, eq(mailThreads.accountId, mailAccounts.id))
    .where(and(eq(mailThreads.id, threadId), eq(mailAccounts.userId, userId))).limit(1);
  if (!owned) return null;
  const [draft] = await db.insert(mailDrafts).values({ id: randomUUID(), userId, threadId, subject, bodyText: encryptMailSecret(bodyText) }).returning();
  return draft ? { ...draft, bodyText } : null;
}
