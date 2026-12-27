import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import {
  cashfreeRequest,
  confirmCashfreePackagePurchase,
  confirmCashfreeTopUp,
  getCashfreeConfig,
  getVerifiedCashfreePayment,
} from "@/lib/cashfree";

type CashfreeOrder = {
  order_id: string;
  order_amount: number | string;
  order_currency: string;
  order_status: string;
  payment_session_id?: string;
};

type PendingTransaction = {
  id: string;
  status: string;
  amount_minor: string;
  currency: string;
  kind: "TOP_UP" | "TOKEN_PURCHASE";
  cashfree_order_id: string | null;
  reference: string | null;
};

export async function POST(request: Request) {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status !== "authenticated") {
    return Response.json(
      { error: { code: "UNAUTHENTICATED", message: "Sign in to continue your payment." } },
      { status: identity.status === "unavailable" ? 503 : 401 },
    );
  }

  const limit = await enforceRateLimit({ policy: "mutation", request, userId: identity.user.id });
  if (!limit.allowed) return rateLimitResponse(limit);

  const config = getCashfreeConfig();
  if (!config.enabled || !config.ready) {
    return Response.json(
      { error: { code: "CASHFREE_NOT_CONFIGURED", message: "Cashfree checkout is not currently enabled." } },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: { code: "INVALID_JSON", message: "Invalid request body." } }, { status: 400 });
  }
  const transactionId = body && typeof body === "object" && !Array.isArray(body)
    ? (body as Record<string, unknown>).transactionId
    : null;
  if (typeof transactionId !== "string" || !/^[0-9a-f-]{36}$/i.test(transactionId)) {
    return Response.json({ error: { code: "INVALID_TRANSACTION", message: "Select a valid pending transaction." } }, { status: 400 });
  }

  const database = getDatabase();
  if (!database) {
    return Response.json({ error: { code: "DATABASE_UNAVAILABLE", message: "Payment services are unavailable." } }, { status: 503 });
  }

  try {
    const rows = await database.execute(sql`
      SELECT id,status,amount_minor::text AS amount_minor,currency,kind,cashfree_order_id,reference
      FROM admitos_money_transactions
      WHERE id=${transactionId} AND user_id=${identity.user.id}
        AND kind IN ('TOP_UP','TOKEN_PURCHASE')
      LIMIT 1
    `) as unknown as PendingTransaction[];
    const transaction = rows[0];
    if (!transaction) {
      return Response.json({ error: { code: "TRANSACTION_NOT_FOUND", message: "That payment attempt was not found in your account." } }, { status: 404 });
    }
    if (transaction.status === "CONFIRMED") {
      return Response.json({ data: { status: "CONFIRMED", message: "This payment is already confirmed. Your account benefits are active." } }, { headers: { "Cache-Control": "no-store" } });
    }
    if (transaction.status !== "PENDING") {
      return Response.json({ error: { code: "TRANSACTION_NOT_PENDING", message: "This payment attempt is no longer pending. Refresh your transaction history." } }, { status: 409 });
    }

    const orderId = transaction.cashfree_order_id || transaction.reference || "";
    if (!/^admitos_[a-f0-9]{32}$/.test(orderId)) {
      return Response.json({ error: { code: "ORDER_REFERENCE_MISSING", message: "Cashfree did not return a reusable order reference for this attempt. Contact support@admitos.in with this transaction." } }, { status: 409 });
    }

    const order = await cashfreeRequest<CashfreeOrder>("/orders/" + encodeURIComponent(orderId));
    if (order.order_id !== orderId || order.order_currency !== "INR" ||
        Math.round(Number(order.order_amount) * 100) !== Number(transaction.amount_minor)) {
      return Response.json({ error: { code: "ORDER_DETAILS_MISMATCH", message: "Cashfree order details do not match this transaction. No credits were added." } }, { status: 409 });
    }

    if (order.order_status === "PAID") {
      // Cashfree can expose the PAID order before the payments-list endpoint
      // exposes its terminal SUCCESS record. Retry briefly before returning a
      // pending reconciliation result; never credit from order status alone.
      let payment = await getVerifiedCashfreePayment(orderId, Number(transaction.amount_minor));
      for (let attempt = 0; !payment && attempt < 2; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 700));
        payment = await getVerifiedCashfreePayment(orderId, Number(transaction.amount_minor));
      }
      if (!payment) {
        console.warn("Cashfree order is PAID but no matching SUCCESS payment is visible yet", { orderId, transactionId: transaction.id });
        return Response.json({ data: { status: "PENDING", message: "Cashfree has marked this order as paid. We are waiting for its verified payment record; no duplicate payment was created and no unverified credits were added. Refresh in a moment." } }, { headers: { "Cache-Control": "no-store" } });
      }
      if (transaction.kind === "TOKEN_PURCHASE") {
        await confirmCashfreePackagePurchase(database, transaction.id, payment);
      } else {
        await confirmCashfreeTopUp(database, transaction.id, payment);
      }
      return Response.json({ data: { status: "CONFIRMED", message: transaction.kind === "TOKEN_PURCHASE" ? "Payment confirmed. Your package benefits have been credited." : "Payment confirmed. Your wallet has been credited." } }, { headers: { "Cache-Control": "no-store" } });
    }

    if (order.order_status !== "ACTIVE" || !order.payment_session_id) {
      return Response.json(
        { error: { code: "ORDER_NOT_RESUMABLE", message: "Cashfree reports this order as " + order.order_status + ". Refresh your history or contact support@admitos.in; do not create another payment until its status is reconciled." } },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      );
    }

    if (!transaction.cashfree_order_id) {
      await database.execute(sql`
        UPDATE admitos_money_transactions
        SET cashfree_order_id=${orderId},updated_at=now()
        WHERE id=${transaction.id} AND user_id=${identity.user.id} AND status='PENDING'
      `);
    }

    return Response.json(
      { data: { status: "ACTIVE", orderId, paymentSessionId: order.payment_session_id, mode: config.mode } },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Cashfree pending payment resume failed", error instanceof Error ? error.message : "unknown");
    return Response.json(
      { error: { code: "PAYMENT_RESUME_FAILED", message: "Could not safely resume or reconcile this payment. No credits were added." } },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
