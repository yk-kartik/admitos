import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { confirmCashfreePackagePurchase, confirmCashfreeTopUp, getCashfreeConfig, getVerifiedCashfreePayment } from "@/lib/cashfree";

export async function GET(request: Request) {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status !== "authenticated") return Response.json({ error: { code: "UNAUTHENTICATED", message: "Sign in to verify this payment." } }, { status: identity.status === "unavailable" ? 503 : 401 });
  const limit = await enforceRateLimit({ policy: "mutation", request, userId: identity.user.id });
  if (!limit.allowed) return rateLimitResponse(limit);
  if (!getCashfreeConfig().ready) return Response.json({ error: { code: "CASHFREE_NOT_CONFIGURED", message: "Payment verification is not configured." } }, { status: 503 });
  const orderId = new URL(request.url).searchParams.get("order_id")?.trim() ?? "";
  if (!/^admitos_[a-f0-9]{32}$/.test(orderId)) return Response.json({ error: { code: "INVALID_ORDER", message: "Invalid payment order." } }, { status: 400 });
  const database = getDatabase();
  if (!database) return Response.json({ error: { code: "DATABASE_UNAVAILABLE", message: "Wallet services are unavailable." } }, { status: 503 });
  try {
    const rows = await database.execute(sql`
      SELECT id,status,amount_minor::text AS amount_minor,currency,kind
      FROM admitos_money_transactions
      WHERE cashfree_order_id=${orderId} AND user_id=${identity.user.id} AND kind IN ('TOP_UP','DONATION','TOKEN_PURCHASE') LIMIT 1
    `) as unknown as Array<{ id: string; status: string; amount_minor: string; currency: string; kind: string }>;
    const transaction = rows[0];
    if (!transaction) return Response.json({ error: { code: "ORDER_NOT_FOUND", message: "Payment order was not found in your account." } }, { status: 404 });
    if (transaction.status === "CONFIRMED") return Response.json({ data: { status: "CONFIRMED", message: transaction.kind === "DONATION" ? "Thank you for supporting AdmitOS. Your payment is confirmed." : transaction.kind === "TOKEN_PURCHASE" ? "Your package is active. Application allowances and Workspace tokens have been added." : "Your wallet top-up is complete." } }, { headers: { "Cache-Control": "no-store" } });
    if (transaction.currency !== "INR") return Response.json({ error: { code: "CURRENCY_MISMATCH", message: "Unsupported payment currency." } }, { status: 409 });
    const payment = await getVerifiedCashfreePayment(orderId, Number(transaction.amount_minor));
    if (!payment) return Response.json({ data: { status: "PENDING", message: "Cashfree has not confirmed this payment yet. Your wallet has not been credited." } }, { headers: { "Cache-Control": "no-store" } });
    if (transaction.kind === "TOKEN_PURCHASE") {\n      await confirmCashfreePackagePurchase(database, transaction.id, payment);\n    } else if (transaction.kind === "DONATION") {
      await database.execute(sql`
        UPDATE admitos_money_transactions
        SET status='CONFIRMED',cashfree_payment_id=${String(payment.cf_payment_id)},
            cashfree_payment_status='SUCCESS',
            cashfree_payment_time=${payment.payment_time && Number.isFinite(Date.parse(payment.payment_time)) ? new Date(payment.payment_time).toISOString() : null},
            updated_at=now()
        WHERE id=${transaction.id} AND kind='DONATION' AND status<>'CONFIRMED'
      `);
    } else {
      await confirmCashfreeTopUp(database, transaction.id, payment);
    }
    const finalRows = await database.execute(sql`SELECT status FROM admitos_money_transactions WHERE id=${transaction.id} LIMIT 1`) as unknown as Array<{ status: string }>;
    const confirmed = finalRows[0]?.status === "CONFIRMED";
    return Response.json({ data: { status: confirmed ? "CONFIRMED" : "PENDING", message: confirmed ? (transaction.kind === "DONATION" ? "Thank you for supporting AdmitOS. Your payment is confirmed." : transaction.kind === "TOKEN_PURCHASE" ? "Your package is active. Application allowances and Workspace tokens have been added." : "Your wallet top-up is complete.") : "Payment confirmation is still processing." } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Cashfree payment verification failed", error instanceof Error ? error.message : "unknown");
    return Response.json({ error: { code: "PAYMENT_VERIFICATION_FAILED", message: "Could not verify payment right now. Your wallet has not been credited by this check." } }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
