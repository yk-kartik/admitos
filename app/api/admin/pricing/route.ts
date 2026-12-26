import { getAdminGate } from "@/lib/admin-2fa";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { getPricingConfig, savePricingConfig, validatePricingConfig } from "@/lib/pricing";

export const dynamic = "force-dynamic";

async function requireVerifiedAdmin(request: Request) {
  const gate = await getAdminGate(request.headers);
  if (gate.status !== "authenticated") {
    return { response: Response.json({ error: { message: "Admin sign-in required." } }, { status: gate.status === "unavailable" ? 503 : gate.status === "unauthenticated" ? 401 : 403 }) } as const;
  }
  if (gate.role !== "admin") return { response: Response.json({ error: { message: "Admin role required." } }, { status: 403 }) } as const;
  if (!gate.verified) return { response: Response.json({ error: { message: "Authenticator verification required." } }, { status: 403 }) } as const;
  return { user: gate.user } as const;
}

export async function GET(request: Request) {
  const access = await requireVerifiedAdmin(request);
  if ("response" in access) return access.response;
  const result = await getPricingConfig();
  return Response.json({ data: result.config, persisted: result.persisted }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: Request) {
  const access = await requireVerifiedAdmin(request);
  if ("response" in access) return access.response;
  const limit = await enforceRateLimit({ policy: "mutation", request, userId: access.user.id });
  if (!limit.allowed) return rateLimitResponse(limit);
  const body = await request.json().catch(() => null) as { config?: unknown } | null;
  if (!validatePricingConfig(body?.config)) {
    return Response.json({ error: { message: "Pricing settings are invalid. Check package prices, multipliers and all country entries. India must remain in the low-income tier." } }, { status: 400 });
  }
  try {
    await savePricingConfig(body.config, access.user.id);
    return Response.json({ data: body.config, saved: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Admin pricing save failed", error instanceof Error ? error.message : "unknown");
    return Response.json({ error: { message: "Could not save pricing. Apply database migration 0016 and try again." } }, { status: 503 });
  }
}
