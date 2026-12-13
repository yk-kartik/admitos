import { getAuthenticatedIdentity } from "@/lib/auth";
import { listThreads } from "@/lib/mail-repository";
import { getDatabase } from "@/db/client";
import { eq } from "drizzle-orm";
import { mailAccounts } from "@/db/schema";

export async function GET(request: Request) {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status !== "authenticated") return Response.json({ error: "Authentication required." }, { status: identity.status === "unavailable" ? 503 : 401 });
  const db = getDatabase();
  if (!db) return Response.json({ error: "Database unavailable." }, { status: 503 });
  const accounts = await db.select({ id: mailAccounts.id }).from(mailAccounts).where(eq(mailAccounts.userId, identity.user.id));
  const results = await Promise.all(accounts.map(async (account) => ({ accountId: account.id, threads: await listThreads(identity.user.id, account.id) ?? [] })));
  return Response.json({ threads: results.flatMap((result) => result.threads.map((thread) => ({ ...thread, accountId: result.accountId }))) });
}
