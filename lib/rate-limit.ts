import { isIP } from "node:net";
import { Redis } from "@upstash/redis";
import { Ratelimit } from "@upstash/ratelimit";

export type RateLimitPolicy =
  | "auth"
  | "otp"
  | "oauth"
  | "mail_sync"
  | "mail_send"
  | "ai"
  | "mutation"
  | "general";

type PolicyConfig = {
  max: number;
  windowSeconds: number;
  failureMode: "fail_closed" | "degrade";
};

type RateLimitResult =
  | { allowed: true; remaining: number; reset: number; limit: number }
  | { allowed: false; remaining: number; reset: number; limit: number; reason: "rate_limited" | "unavailable" }
  | { allowed: true; remaining: number; reset: number; limit: number; degraded: true };

type LocalBucket = { count: number; reset: number };
type DistributedLimiter = InstanceType<typeof Ratelimit>;

const localBuckets = new Map<string, LocalBucket>();

const defaults: Record<RateLimitPolicy, PolicyConfig> = {
  auth: { max: 10, windowSeconds: 600, failureMode: "fail_closed" },
  otp: { max: 3, windowSeconds: 60, failureMode: "fail_closed" },
  oauth: { max: 10, windowSeconds: 600, failureMode: "fail_closed" },
  mail_sync: { max: 10, windowSeconds: 3600, failureMode: "fail_closed" },
  mail_send: { max: 10, windowSeconds: 3600, failureMode: "fail_closed" },
  ai: { max: 20, windowSeconds: 3600, failureMode: "fail_closed" },
  mutation: { max: 120, windowSeconds: 3600, failureMode: "degrade" },
  general: { max: 300, windowSeconds: 3600, failureMode: "degrade" },
};

const envNames: Record<RateLimitPolicy, [string, string]> = {
  auth: ["ADMITOS_RATE_LIMIT_AUTH_MAX", "ADMITOS_RATE_LIMIT_AUTH_WINDOW_SECONDS"],
  otp: ["ADMITOS_RATE_LIMIT_OTP_MAX", "ADMITOS_RATE_LIMIT_OTP_WINDOW_SECONDS"],
  oauth: ["ADMITOS_RATE_LIMIT_OAUTH_MAX", "ADMITOS_RATE_LIMIT_OAUTH_WINDOW_SECONDS"],
  mail_sync: ["ADMITOS_RATE_LIMIT_MAIL_SYNC_MAX", "ADMITOS_RATE_LIMIT_MAIL_SYNC_WINDOW_SECONDS"],
  mail_send: ["ADMITOS_RATE_LIMIT_MAIL_SEND_MAX", "ADMITOS_RATE_LIMIT_MAIL_SEND_WINDOW_SECONDS"],
  ai: ["ADMITOS_RATE_LIMIT_AI_MAX", "ADMITOS_RATE_LIMIT_AI_WINDOW_SECONDS"],
  mutation: ["ADMITOS_RATE_LIMIT_MUTATION_MAX", "ADMITOS_RATE_LIMIT_MUTATION_WINDOW_SECONDS"],
  general: ["ADMITOS_RATE_LIMIT_GENERAL_MAX", "ADMITOS_RATE_LIMIT_GENERAL_WINDOW_SECONDS"],
};

function positiveInteger(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 1_000_000 ? parsed : fallback;
}

export function hasUpstashConfig(env: NodeJS.ProcessEnv = process.env): boolean {
  const url = env.UPSTASH_REDIS_REST_URL?.trim();
  const token = env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && Boolean(parsed.host);
  } catch {
    return false;
  }
}

export function getRateLimitPolicyConfig(policy: RateLimitPolicy, env = process.env): PolicyConfig {
  const [maxName, windowName] = envNames[policy];
  return {
    ...defaults[policy],
    max: positiveInteger(env[maxName], defaults[policy].max),
    windowSeconds: positiveInteger(env[windowName], defaults[policy].windowSeconds),
  };
}

function normalizeIp(value: string | null): string {
  if (!value) return "unknown";
  const candidate = value.split(",")[0]?.trim();
  if (!candidate) return "unknown";
  if (isIP(candidate)) return candidate.toLowerCase();
  return "unknown";
}

export function getTrustedClientIp(request: Request): string {
  if (process.env.NODE_ENV !== "production") {
    const header = request.headers.get("x-vercel-forwarded-for");
    if (header !== null) return normalizeIp(header);
    return "local";
  }
  return normalizeIp(request.headers.get("x-vercel-forwarded-for"));
}

function localLimit(key: string, config: PolicyConfig): RateLimitResult {
  const now = Date.now();
  const current = localBuckets.get(key);
  const bucket = current && current.reset > now
    ? current
    : { count: 0, reset: now + config.windowSeconds * 1000 };
  bucket.count += 1;
  localBuckets.set(key, bucket);
  // Keep process-local fallback memory bounded during long-running dev/test processes.
  if (localBuckets.size > 10_000) {
    for (const [entryKey, entry] of localBuckets) {
      if (entry.reset <= now) localBuckets.delete(entryKey);
    }
  }
  const remaining = Math.max(0, config.max - bucket.count);
  return bucket.count <= config.max
    ? { allowed: true, remaining, reset: bucket.reset, limit: config.max }
    : { allowed: false, remaining: 0, reset: bucket.reset, limit: config.max, reason: "rate_limited" };
}

const limiterCache = new Map<string, DistributedLimiter>();

function getDistributedLimiter(
  policy: RateLimitPolicy,
  config: PolicyConfig,
  env: NodeJS.ProcessEnv,
): DistributedLimiter | null {
  const url = env.UPSTASH_REDIS_REST_URL?.trim();
  const token = env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!hasUpstashConfig(env) || !url || !token) return null;
  const cacheKey = `${policy}:${config.max}:${config.windowSeconds}:${url}:${token}`;
  const existing = limiterCache.get(cacheKey);
  if (existing) return existing;
  const redis = new Redis({ url, token });
  const limiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(config.max, `${config.windowSeconds} s`),
    prefix: `admitos:${policy}`,
    analytics: false,
  });
  limiterCache.set(cacheKey, limiter);
  return limiter;
}

export type EnforceRateLimitOptions = {
  policy: RateLimitPolicy;
  request: Request;
  userId?: string | null;
  env?: NodeJS.ProcessEnv;
};

export async function enforceRateLimit(options: EnforceRateLimitOptions): Promise<RateLimitResult & { degraded?: boolean }> {
  const { policy, request, userId, env = process.env } = options;
  const config = getRateLimitPolicyConfig(policy, env);
  const ip = getTrustedClientIp(request);
  const safeUserId = userId && /^[a-zA-Z0-9_-]{1,128}$/.test(userId) ? userId : null;

  const identifiers: string[] = [`${policy}:ip:${ip}`];
  if (safeUserId) identifiers.push(`${policy}:user:${safeUserId}`);

  const url = env.UPSTASH_REDIS_REST_URL?.trim();
  const token = env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) {
    if (env.NODE_ENV === "production") {
      if (config.failureMode === "fail_closed") {
        console.warn("Rate limiter unavailable", { policy, reason: "missing_credentials", mode: "fail_closed" });
        const reset = Date.now() + config.windowSeconds * 1000;
        return { allowed: false, remaining: 0, reset, limit: config.max, reason: "unavailable" };
      }
      console.warn("Rate limiter unavailable", { policy, reason: "missing_credentials", mode: "degrade" });
      return { allowed: true, remaining: config.max, reset: Date.now() + config.windowSeconds * 1000, limit: config.max, degraded: true };
    }

    for (const identifier of identifiers) {
      const result = localLimit(identifier, config);
      if (!result.allowed) return result;
    }
    return { allowed: true, remaining: config.max, reset: Date.now() + config.windowSeconds * 1000, limit: config.max };
  }

  let reset = Date.now() + config.windowSeconds * 1000;
  let remaining = config.max;
  try {
    const limiter = getDistributedLimiter(policy, config, env);
    if (!limiter) {
      if (config.failureMode === "fail_closed") {
        return { allowed: false, remaining: 0, reset, limit: config.max, reason: "unavailable" };
      }
      return { allowed: true, remaining: config.max, reset, limit: config.max, degraded: true };
    }
    for (const identifier of identifiers) {
      const result = await limiter.limit(identifier);
      reset = result.reset;
      remaining = Math.min(remaining, result.remaining);
      if (!result.success) {
        return { allowed: false, remaining: result.remaining, reset: result.reset, limit: result.limit, reason: "rate_limited" };
      }
    }
    return { allowed: true, remaining, reset, limit: config.max };
  } catch {
    console.warn("Rate limiter infrastructure failure", { policy, mode: config.failureMode });
    if (config.failureMode === "fail_closed") {
      return { allowed: false, remaining: 0, reset, limit: config.max, reason: "unavailable" };
    }
    return { allowed: true, remaining: config.max, reset, limit: config.max, degraded: true };
  }
}

export function rateLimitResponse(result: RateLimitResult): Response {
  const unavailable = !result.allowed && result.reason === "unavailable";
  const retryAfter = Math.max(1, Math.ceil((result.reset - Date.now()) / 1000));
  return Response.json(
    {
      error: {
        code: unavailable ? "RATE_LIMITER_UNAVAILABLE" : "RATE_LIMITED",
        message: unavailable
          ? "Request protection is temporarily unavailable. Please try again shortly."
          : "Too many requests. Please retry later.",
      },
    },
    {
      status: unavailable ? 503 : 429,
      headers: {
        "Retry-After": String(retryAfter),
        "Cache-Control": "no-store",
        "X-RateLimit-Limit": String(result.limit),
        "X-RateLimit-Remaining": "0",
        "X-RateLimit-Reset": String(Math.ceil(result.reset / 1000)),
      },
    },
  );
}

export function getBetterAuthSecondaryStorage() {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!hasUpstashConfig() || !url || !token) return undefined;
  const redis = new Redis({ url, token });
  return {
    get: async (key: string) => redis.get(key),
    getAndDelete: async (key: string): Promise<string | null> => {
      const value = await redis.eval(
        "local value = redis.call('GET', KEYS[1]); if value then redis.call('DEL', KEYS[1]); end; return value",
        [key],
        [],
      );
      return value as unknown as string | null;
    },
    increment: async (key: string, ttl: number): Promise<number> => {
      const value = await redis.eval(
        "local value = redis.call('INCR', KEYS[1]); if value == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]); end; return value",
        [key],
        [String(Math.max(1, Math.floor(ttl)))],
      );
      return Number(value);
    },
    set: async (key: string, value: string, ttl?: number) => {
      if (typeof ttl === "number" && Number.isFinite(ttl) && ttl > 0) await redis.set(key, value, { ex: Math.ceil(ttl) });
      else await redis.set(key, value);
    },
    delete: async (key: string) => {
      await redis.del(key);
      return null;
    },
  };
}
