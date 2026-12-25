import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";

// Sensitive route handlers enforce their own policy after authentication so
// they can apply both trusted-IP and verified-user buckets. Better Auth also
// owns per-endpoint counters; the proxy adds an external fail-closed IP guard.
function proxyPolicy(pathname: string, method: string): "auth" | "otp" | "general" | null {
  // Sign-out must remain reachable even if the shared auth IP bucket is full
  // or the backing rate-limit store is temporarily unavailable.
  if (pathname === "/api/auth/sign-out" && method === "POST") return null;
  // Keep an external fail-closed IP guard in front of Better Auth. Better Auth's
  // own counters remain an additional per-endpoint defence, not the only one.
  if (pathname === "/api/auth/sign-in/email" || pathname === "/api/auth/request-password-reset" || pathname === "/api/auth/reset-password") return null;
  // Session polling is read-only and frequent; keep it on the degraded general bucket
  // so a temporary rate-limit-store issue cannot make every page appear signed out.
  if (pathname === "/api/auth/get-session") return "general";
  if (pathname.startsWith("/api/auth/")) {
    return pathname.includes("otp") || pathname.includes("verification") ? "otp" : "auth";
  }
  if (pathname === "/api/advisor" && method === "POST") return null;
  if (pathname === "/api/profile" && method === "PUT") return null;
  if (pathname === "/api/applications" && method === "POST") return null;
  if (/^\/api\/applications\/[^/]+\/copilot$/.test(pathname) && method === "PUT") return null;
  if (/^\/api\/applications\/[^/]+$/.test(pathname) && method === "PATCH") return null;
  if ((pathname === "/api/mail/google/connect" || pathname === "/api/mail/google/callback") && method === "GET") return null;
  if (pathname === "/api/mail/sync" && method === "POST") return null;
  if (/^\/api\/mail\/drafts\/[^/]+\/send$/.test(pathname) && method === "POST") return null;
  if (/^\/api\/mail\/drafts\/[^/]+$/.test(pathname) && method === "PATCH") return null;
  if (/^\/api\/mail\/threads\/[^/]+\/draft$/.test(pathname) && method === "POST") return null;
  if (pathname === "/api/mail/agent/chat" && method === "POST") return null;
  if (/^\/api\/mail\/accounts\/[^/]+$/.test(pathname) && method === "DELETE") return null;
  return "general";
}

async function verifyTurnstile(request: NextRequest): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  // Keep local/dev and not-yet-configured environments usable. When a secret
  // is configured, every password sign-in and email sign-up must pass review.
  if (!secret) return process.env.NODE_ENV !== "production";

  let token = "";
  try {
    const body = await request.clone().json() as { turnstileToken?: unknown };
    token = typeof body.turnstileToken === "string" ? body.turnstileToken : "";
  } catch {
    return false;
  }
  if (!token) return false;

  const form = new URLSearchParams({ secret, response: token });
  const remoteIp = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (remoteIp) form.set("remoteip", remoteIp);

  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
    if (!response.ok) return false;
    const result = await response.json() as { success?: boolean };
    return result.success === true;
  } catch {
    return false;
  }
}
export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const isPasswordAuth = request.method === "POST" &&
    (pathname === "/api/auth/sign-in/email" || pathname === "/api/auth/sign-up/email");
  if (isPasswordAuth && !(await verifyTurnstile(request))) {
    return NextResponse.json(
      { message: "Security verification failed. Please complete the challenge and try again." },
      { status: 403 },
    );
  }

  const policy = proxyPolicy(pathname, request.method);
  if (!policy) return NextResponse.next();

  // Route-specific handlers enforce their own policy after authentication.
  // All other API paths receive a broad IP bucket here.
  const result = await enforceRateLimit({ policy, request });
  if (!result.allowed) return rateLimitResponse(result);

  const response = NextResponse.next();
  response.headers.set("X-RateLimit-Limit", String(result.limit));
  response.headers.set("X-RateLimit-Remaining", String(result.remaining));
  response.headers.set("X-RateLimit-Reset", String(Math.ceil(result.reset / 1000)));
  if (result.degraded) response.headers.set("X-RateLimit-Degraded", "true");
  return response;
}

export const config = { matcher: ["/api/:path*"] };
