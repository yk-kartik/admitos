import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { cashfreeRequest, getCashfreeConfig, getCashfreeOrderExpiryTime } from "@/lib/cashfree";
import { getPricingConfig } from "@/lib/pricing";
import { getPackageCheckoutPrice } from "@/lib/package-checkout";

type CreateOrderResponse = { order_id: string; payment_session_id: string };

export async function POST(request: Request) {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status !== "authenticated") return Response.json({ error: { code: "UNAUTHENTICATED", message: "Sign in to purchase a package." } }, { status: identity.status === "unavailable" ? 503 : 401 });
  const limit = await enforceRateLimit({ policy: "mutation", request, userId: identity.user.id });
  if (!limit.allowed) return rateLimitResponse(limit);
  const config = getCashfreeConfig();
  if (!config.enabled || !config.ready) return Response.json({ error: { code: "CASHFREE_NOT_CONFIGURED", message: "Package checkout is not enabled yet." } }, { status: 503, headers: { "Cache-Control": "no-store" } });
  const database = getDatabase();
  if (!database) return Response.json({ error: { code: "DATABASE_UNAVAILABLE", message: "Package purchases are unavailable." } }, { status: 503 });
  const entitlementSchema = await database.execute(sql.raw("SELECT to_regclass('application_entitlement_ledger') IS NOT NULL AS ready")) as unknown as Array<{ready:boolean}>;
  if (!entitlementSchema[0]?.ready) return Response.json({ error: { code: "PACKAGE_SCHEMA_NOT_READY", message: "Package checkout is temporarily unavailable while the application allowance migration is pending." } }, { status: 503 });
  const body = await request.json().catch(() => null) as { packageId?: unknown; phone?: unknown } | null;
  const packageId = typeof body?.packageId === "string" ? body.packageId : "";
  const phone = typeof body?.phone === "string" ? body.phone.replace(/[^0-9+]/g, "") : "";
  if (!/^(starter|basic|plus|pro)$/.test(packageId) || !/^\+?[0-9]{8,15}$/.test(phone)) {
    return Response.json({ error: { code: "INVALID_INPUT", message: "Select a package and enter a valid international mobile number." } }, { status: 400 });
  }
  const countryCode = (request.headers.get("x-vercel-ip-country") || request.headers.get("cf-ipcountry") || "IN").toUpperCase();
  let price: Awaited<ReturnType<typeof getPackageCheckoutPrice>>;
  let packageConfig: Awaited<ReturnType<typeof getPricingConfig>>["config"];
  try {
    const { config: pricing } = await getPricingConfig();
    packageConfig = pricing;
    price = await getPackageCheckoutPrice(pricing, packageId, countryCode);
  } catch (error) {
    return Response.json({ error: { code: "PRICE_UNAVAILABLE", message: error instanceof Error ? error.message : "Could not calculate the current checkout price." } }, { status: 503 });
  }
  const transactionId = randomUUID();
  const orderId = "admitos_" + randomUUID().replace(/-/g, "");
  const appOrigin = (process.env.ADMITOS_APP_URL?.trim() || process.env.BETTER_AUTH_URL?.trim() || "https://www.admitos.in").replace(/\/+$/, "");
  let originUrl: URL;
  try {
    originUrl = new URL(appOrigin);
    if (originUrl.protocol !== "https:") throw new Error("HTTPS required");
    if (originUrl.hostname === "admitos.in") originUrl.hostname = "www.admitos.in";
  } catch {
    return Response.json({ error: { code: "APP_URL_INVALID", message: "The public HTTPS URL is not configured correctly." } }, { status: 503 });
  }
  const snapshot = {
    provider: "cashfree", purpose: "package_purchase", packageId: price.packageId,
    packageName: price.packageName, applications: packageConfig.packages.find((item) => item.id === packageId)?.applications ?? 0,
    tokens: packageConfig.packages.find((item) => item.id === packageId)?.tokens ?? 0,
    localAmount: price.localAmount, localCurrency: price.localCurrency, countryCode: price.countryCode,
    inrAmount: price.inrAmount, inrAmountMinor: price.inrAmountMinor,
    localPerINR: price.localPerINR, fxDate: price.fxDate, fxSource: "Frankfurter",
  };
  try {
    await database.execute(sql`
      INSERT INTO admitos_money_transactions (id,user_id,kind,status,amount_minor,currency,title,reference,metadata)
      VALUES (${transactionId},${identity.user.id},'TOKEN_PURCHASE','PENDING',${price.inrAmountMinor},'INR',${price.packageName + " package"},${orderId},${JSON.stringify(snapshot)}::jsonb)
    `);
    const created = await cashfreeRequest<CreateOrderResponse>("/orders", {
      method: "POST",
      body: JSON.stringify({
        order_id: orderId, order_amount: price.inrAmount, order_currency: "INR", order_expiry_time: getCashfreeOrderExpiryTime(),
        customer_details: { customer_id: identity.user.id.slice(0, 50), customer_email: identity.user.email, customer_phone: phone },
        order_note: "AdmitOS " + price.packageName + " package",
        order_meta: {
          return_url: originUrl.origin + "/money?cashfree_order_id={order_id}",
          notify_url: originUrl.origin + "/api/payments/cashfree/webhook",
        },
      }),
    }, randomUUID());
    if (!created.payment_session_id || created.order_id !== orderId) throw new Error("Cashfree returned an incomplete order response.");
    await database.execute(sql`UPDATE admitos_money_transactions SET cashfree_order_id=${orderId},updated_at=now() WHERE id=${transactionId} AND user_id=${identity.user.id}`);
    return Response.json({ data: { transactionId, orderId, paymentSessionId: created.payment_session_id, mode: config.mode, localAmount: price.localAmount, localCurrency: price.localCurrency, inrAmount: price.inrAmount, fxDate: price.fxDate } }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Cashfree package order failed", error instanceof Error ? error.message : "unknown");
    await database.execute(sql`UPDATE admitos_money_transactions SET status='FAILED',updated_at=now() WHERE id=${transactionId} AND status='PENDING'`).catch(() => undefined);
    return Response.json({ error: { code: "PACKAGE_ORDER_FAILED", message: "Could not start package checkout. No package benefits have been added." } }, { status: 502 });
  }
}
