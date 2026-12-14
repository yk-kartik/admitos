import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit, rateLimitResponse, type RateLimitPolicy } from "@/lib/rate-limit";

function policyForPath(pathname: string, method: string): RateLimitPolicy | null {
  if (pathname.startsWith("/api/auth/")) return pathname.includes("otp") || pathname.includes("verification") ? "otp" : "auth";
  if (pathname.startsWith("/api/mail/google/")) return "oauth";
  if (pathname === "/api/mail/sync") return "mail_sync";
  if (pathname.includes("/send")) return "mail_send";
  if (
    pathname === "/api/advisor" ||
    pathname.includes("/copilot") ||
    pathname.startsWith("/api/mail/threads/") && pathname.endsWith("/draft") ||
    pathname === "/api/mail/agent/chat"
  ) return "ai";
  if (["POST", "PUT", "PATCH", "DELETE"].includes(method) &&
      (pathname.startsWith("/api/applications") || pathname === "/api/profile" || pathname.startsWith("/api/mail/"))) {
    return "mutation";
  }
  return null;
}

export async function proxy(request: NextRequest) {
  const policy = policyForPath(request.nextUrl.pathname, request.method);
  if (!policy) return NextResponse.next();

  const result = await enforceRateLimit({
    policy,
    request,
  });
  if (!result.allowed) return rateLimitResponse(result);
  const response = NextResponse.next();
  response.headers.set("X-RateLimit-Limit", String(result.limit));
  response.headers.set("X-RateLimit-Remaining", String(result.remaining));
  response.headers.set("X-RateLimit-Reset", String(Math.ceil(result.reset / 1000)));
  return response;
}

export const config = {
  matcher: ["/api/:path*"],
};
