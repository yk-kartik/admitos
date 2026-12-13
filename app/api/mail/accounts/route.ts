import { eq } from "drizzle-orm";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { getDatabase } from "@/db/client";
import { mailAccounts } from "@/db/schema";

export async function GET(request: Request) {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status !== "authenticated") return Response.json({ error: "Authentication required." }, { status: identity.status === "unavailable" ? 503 : 401 });
  const db = getDatabase();
  if (!db) return Response.json({ error: "Database unavailable." }, { status: 503 });
  const accounts = await db.select({ id: mailAccounts.id, provider: mailAccounts.provider, email: mailAccounts.email, status: mailAccounts.status, createdAt: mailAccounts.createdAt })
    .from(mailAccounts).where(eq(mailAccounts.userId, identity.user.id));
  return Response.json({ accounts });
}
