import assert from "node:assert/strict";
import test from "node:test";
import {
  enforceRateLimit,
  getRateLimitPolicyConfig,
  getTrustedClientIp,
  rateLimitResponse,
} from "../lib/rate-limit.ts";

function request(ip = null) {
  const headers = new Headers();
  if (ip) headers.set("x-vercel-forwarded-for", ip);
  return new Request("https://admitos.example.test/api/test", { headers, method: "POST" });
}

test("policy configuration is positive and bounded", () => {
  const config = getRateLimitPolicyConfig("auth", {
    ADMITOS_RATE_LIMIT_AUTH_MAX: "6",
    ADMITOS_RATE_LIMIT_AUTH_WINDOW_SECONDS: "120",
  });
  assert.deepEqual(config, { max: 6, windowSeconds: 120, failureMode: "fail_closed" });

  assert.equal(getRateLimitPolicyConfig("auth", {
    ADMITOS_RATE_LIMIT_AUTH_MAX: "-1",
  }).max, 10);
  assert.deepEqual(getRateLimitPolicyConfig("page", {}), {
    max: 1200, windowSeconds: 3600, failureMode: "degrade",
  });
});

test("trusted Vercel client IP parsing rejects malformed forwarding values", () => {
  assert.equal(getTrustedClientIp(request("203.0.113.10, 70.41.3.18")), "203.0.113.10");
  assert.equal(getTrustedClientIp(request("not an ip")), "unknown");
  assert.equal(getTrustedClientIp(request("not-an-ip")), "unknown");
  assert.equal(getTrustedClientIp(request("2001:db8::1")), "2001:db8::1");
});

test("trusted proxy IP header can be configured outside Vercel", () => {
  const headers = new Headers({ "cf-connecting-ip": "203.0.113.11" });
  const request = new Request("https://admitos.example.test/api/test", { headers });
  assert.equal(getTrustedClientIp(request, {
    NODE_ENV: "production",
    TRUSTED_PROXY_IP_HEADER: "CF-Connecting-IP",
  }), "203.0.113.11");
});

test("local limiter allows below limit and rejects above limit", async () => {
  const env = { NODE_ENV: "test", UPSTASH_REDIS_REST_URL: "", UPSTASH_REDIS_REST_TOKEN: "" };
  for (let index = 0; index < 3; index++) {
    const result = await enforceRateLimit({ policy: "otp", request: request("198.51.100.20"), env });
    assert.equal(result.allowed, true);
  }
  const exceeded = await enforceRateLimit({ policy: "otp", request: request("198.51.100.20"), env });
  assert.equal(exceeded.allowed, false);
  const response = rateLimitResponse(exceeded);
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After") !== null, true);
  assert.equal(response.headers.get("X-RateLimit-Remaining"), "0");
  assert.equal((await response.json()).error.code, "RATE_LIMITED");
});

test("separate IP buckets do not share counts", async () => {
  const env = { NODE_ENV: "test", UPSTASH_REDIS_REST_URL: "", UPSTASH_REDIS_REST_TOKEN: "" };
  await enforceRateLimit({ policy: "ai", request: request("192.0.2.1"), env });
  const second = await enforceRateLimit({ policy: "ai", request: request("192.0.2.2"), env });
  assert.equal(second.allowed, true);
});

test("separate authenticated user buckets do not share counts", async () => {
  const env = { NODE_ENV: "test", UPSTASH_REDIS_REST_URL: "", UPSTASH_REDIS_REST_TOKEN: "" };
  await enforceRateLimit({ policy: "ai", request: request("192.0.2.10"), userId: "user-a", env });
  await enforceRateLimit({ policy: "ai", request: request("192.0.2.11"), userId: "user-b", env });
  const second = await enforceRateLimit({ policy: "ai", request: request("192.0.2.12"), userId: "user-b", env });
  assert.equal(second.allowed, true);
});

test("production fails closed for sensitive policies without credentials", async () => {
  const env = { NODE_ENV: "production", UPSTASH_REDIS_REST_URL: "", UPSTASH_REDIS_REST_TOKEN: "" };
  const result = await enforceRateLimit({ policy: "auth", request: request("203.0.113.44"), env });
  assert.equal(result.allowed, false);
  assert.equal(result.limit, 10);
  const response = rateLimitResponse(result);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, "RATE_LIMITER_UNAVAILABLE");
});

test("production fails closed for sensitive policies with an explicit unavailable response", async () => {
  const env = { NODE_ENV: "production", UPSTASH_REDIS_REST_URL: "", UPSTASH_REDIS_REST_TOKEN: "" };
  const result = await enforceRateLimit({ policy: "mail_send", request: request("203.0.113.46"), env });
  const response = rateLimitResponse(result);
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
});

test("production degrades non-critical mutation limits without credentials", async () => {
  const env = { NODE_ENV: "production", UPSTASH_REDIS_REST_URL: "", UPSTASH_REDIS_REST_TOKEN: "" };
  const result = await enforceRateLimit({ policy: "mutation", request: request("203.0.113.45"), env });
  assert.equal(result.allowed, true);
  assert.equal(result.degraded, true);
});

test("concurrent requests remain bounded", async () => {
  const env = { NODE_ENV: "test", UPSTASH_REDIS_REST_URL: "", UPSTASH_REDIS_REST_TOKEN: "" };
  const results = await Promise.all(Array.from({ length: 8 }, () => enforceRateLimit({
    policy: "otp",
    request: request("198.51.100.99"),
    env,
  })));
  assert.equal(results.filter((result) => result.allowed).length <= 3, true);
});
