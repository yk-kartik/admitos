import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { getAdminGate } from "@/lib/admin-2fa";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";

async function requireVerifiedAdmin(request: Request) {
  const gate = await getAdminGate(request.headers);
  if (gate.status !== "authenticated") {
    return { response: Response.json({ error: { message: "Admin sign-in required." } }, { status: gate.status === "unavailable" ? 503 : gate.status === "unauthenticated" ? 401 : 403 }) } as const;
  }
  if (gate.role !== "admin") return { response: Response.json({ error: { message: "Admin role required for payment operations." } }, { status: 403 }) } as const;
  if (!gate.verified) return { response: Response.json({ error: { message: "Authenticator verification required." } }, { status: 403 }) } as const;
  const database = getDatabase();
  if (!database) return { response: Response.json({ error: { message: "Database unavailable." } }, { status: 503 }) } as const;
  return { user: gate.user, database } as const;
}

export async function GET(request: Request) {
  const access = await requireVerifiedAdmin(request);
  if ("response" in access) return access.response;
  try {
    const rows = await access.database.execute(sql`
      SELECT t.id, t.user_id AS "userId", u.email AS "userEmail",
        t.application_id AS "applicationId", t.kind, t.status,
        t.amount_minor::text AS "amountMinor", t.currency, t.title,
        t.reference, t.destination_url AS "destinationUrl",
        t.metadata, t.created_at AS "createdAt", t.updated_at AS "updatedAt"
      FROM admitos_money_transactions t
      LEFT JOIN auth_user u ON u.id = t.user_id
      ORDER BY CASE WHEN t.status IN ('PENDING','REPORTED') THEN 0 ELSE 1 END,
        t.created_at DESC
      LIMIT 250
    `);
    return Response.json({ data: rows }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Admin payment queue read failed", error);
    return Response.json({ error: { message: "Could not load payment records. Check that the AdmitOS Money database migration has been applied." } }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  const access = await requireVerifiedAdmin(request);
  if ("response" in access) return access.response;
  const limit = await enforceRateLimit({ policy: "mutation", request, userId: access.user.id });
  if (!limit.allowed) return rateLimitResponse(limit);

  const body = await request.json().catch(() => null) as { id?: unknown; action?: unknown; reason?: unknown } | null;
  const id = typeof body?.id === "string" ? body.id.trim() : "";
  const action = body?.action;
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  if (!id || id.length > 100 || (action !== "approve" && action !== "reject") || reason.length < 8 || reason.length > 500) {
    return Response.json({ error: { message: "Choose a payment, an action, and enter an audit reason of 8–500 characters." } }, { status: 400 });
  }

  const nextStatus = action === "approve" ? "CONFIRMED" : "FAILED";
  try {
    const result = await access.database.execute(sql`
      WITH eligible AS (
        SELECT id, status FROM admitos_money_transactions
        WHERE id = ${id} AND status IN ('PENDING','REPORTED')
          AND kind = 'UNIVERSITY_FEE'
        FOR UPDATE
      ), changed AS (
        UPDATE admitos_money_transactions AS t
        SET status = ${nextStatus}, updated_at = now(),
            metadata = t.metadata || jsonb_build_object('adminReview', jsonb_build_object(
              'reviewedAt', now(), 'reviewedBy', ${access.user.id}, 'reason', ${reason}
            ))
        FROM eligible
        WHERE t.id = eligible.id
        RETURNING t.id, t.status, eligible.status AS previous_status
      ), audited AS (
        INSERT INTO admitos_money_admin_audit
          (id, transaction_id, admin_user_id, action, reason, previous_status, new_status)
        SELECT gen_random_uuid()::text, id, ${access.user.id}, ${action}, ${reason},
          previous_status, status
        FROM changed
        RETURNING transaction_id
      )
      SELECT changed.id, changed.status FROM changed
      INNER JOIN audited ON audited.transaction_id = changed.id
    `);
    const rows = result as unknown as Array<{ id: string; status: string }>;
    if (!rows.length) {
      return Response.json({ error: { message: "This payment is no longer pending, or it is not an eligible university-fee report." } }, { status: 409 });
    }
    return Response.json({ data: { id: rows[0].id, status: rows[0].status } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Admin payment review failed", error);
    return Response.json({ error: { message: "Could not save the payment decision. Check that the payment-audit migration has been applied." } }, { status: 503 });
  }
}
