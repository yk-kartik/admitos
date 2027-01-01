import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { Ratelimit } from "@upstash/ratelimit";
import type { Redis } from "@upstash/redis";
import { logger } from "./logger.ts";

export type RateLimitPolicy =
  | "auth" | "otp" | "oauth" | "mail_sync" | "mail_send"
  | "ai" | "mutation" | "general" | "page";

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
const localBuckets = new Map<string, LocalBucket>();
const localAuthStorage = new Map<string, { value: string; expiresAt: number | null }>();
const redisLimiters = new Map<string, Ratelimit>();

const defaults: Record<RateLimitPolicy, PolicyConfig> = {
  auth: { max: 10, windowSeconds: 600, failureMode: "fail_closed" },
  otp: { max: 3, windowSeconds: 60, failureMode: "fail_closed" },
  oauth: { max: 10, windowSeconds: 600, failureMode: "fail_closed" },
  mail_sync: { max: 10, windowSeconds: 3600, failureMode: "fail_closed" },
  mail_send: { max: 10, windowSeconds: 3600, failureMode: "fail_closed" },
  ai: { max: 20, windowSeconds: 3600, failureMode: "fail_closed" },
  mutation: { max: 120, windowSeconds: 3600, failureMode: "degrade" },
  general: { max: 300, windowSeconds: 3600, failureMode: "degrade" },
  // Page navigations are separated from API calls to avoid shared-IP starvation.
  page: { max: 1200, windowSeconds: 3600, failureMode: "degrade" },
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
  page: ["ADMITOS_RATE_LIMIT_PAGE_MAX", "ADMITOS_RATE_LIMIT_PAGE_WINDOW_SECONDS"],
};

function positiveInteger(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 1_000_000 ? parsed : fallback;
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

export function getTrustedClientIp(request: Request, env = process.env): string {
  if (env.NODE_ENV !== "production") {
    const header = request.headers.get("x-vercel-forwarded-for");
    if (header !== null) return normalizeIp(header);
    return "local";
  }
  const configuredHeader = env.TRUSTED_PROXY_IP_HEADER?.trim().toLowerCase();
  if (configuredHeader) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(configuredHeader)) return "unknown";
    return normalizeIp(request.headers.get(configuredHeader));
  }
  return normalizeIp(request.headers.get("x-vercel-forwarded-for"));
}

function localLimit(key: string, config: PolicyConfig): RateLimitResult {
  const now = Date.now();
  const current = localBuckets.get(key);
  const bucket = current && current.reset > now ? current : { count: 0, reset: now + config.windowSeconds * 1000 };
  bucket.count += 1;
  localBuckets.set(key, bucket);
  if (localBuckets.size > 10_000) {
    for (const [entryKey, entry] of localBuckets) if (entry.reset <= now) localBuckets.delete(entryKey);
  }
  const remaining = Math.max(0, config.max - bucket.count);
  return bucket.count <= config.max
    ? { allowed: true, remaining, reset: bucket.reset, limit: config.max }
    : { allowed: false, remaining: 0, reset: bucket.reset, limit: config.max, reason: "rate_limited" };
}

function hashKey(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

async function getRedisLimiter(policy: RateLimitPolicy, config: PolicyConfig, env: NodeJS.ProcessEnv): Promise<Ratelimit | null> {
  if (!env.UPSTASH_REDIS_REST_URL?.trim() || !env.UPSTASH_REDIS_REST_TOKEN?.trim()) return null;
  const { getSharedRedis } = await import("./redis.ts");
  const redis = getSharedRedis(env);
  if (!redis) return null;
  const key = policy + ":" + config.max + ":" + config.windowSeconds;
  let limiter = redisLimiters.get(key);
  if (!limiter) {
    const window: `${number} s` = `${config.windowSeconds} s`;
    limiter = new Ratelimit({
      redis: redis as Redis,
      limiter: Ratelimit.slidingWindow(config.max, window),
      prefix: "admitos:rate-limit:" + policy,
      analytics: false,
    });
    redisLimiters.set(key, limiter);
  }
  return limiter;
}

async function getNeonDatabase() {
  const { getDatabase } = await import("../db/client.ts");
  const database = getDatabase();
  if (!database) throw new Error("DATABASE_URL is not configured");
  return database;
}

export type EnforceRateLimitOptions = {
  policy: RateLimitPolicy;
  request: Request;
  userId?: string | null;
  includeIp?: boolean;
  env?: NodeJS.ProcessEnv;
};

export async function enforceRateLimit(options: EnforceRateLimitOptions): Promise<RateLimitResult & { degraded?: boolean }> {
  const { policy, request, userId, includeIp = true, env = process.env } = options;
  const config = getRateLimitPolicyConfig(policy, env);
  const ip = getTrustedClientIp(request, env);
  const safeUserId = userId && /^[a-zA-Z0-9_-]{1,128}$/.test(userId) ? userId : null;
  // Rotate only the broad general bucket namespace once to release stale shared-IP
  // counters created before page and API traffic were separated. Limits stay unchanged.
  const bucketVersion = policy === "general" ? "v2:" : "";
  const identifiers = includeIp ? [`${policy}:${bucketVersion}ip:${ip}`] : [];
  if (safeUserId) identifiers.push(`${policy}:user:${safeUserId}`);
  if (!identifiers.length) throw new Error("At least one rate-limit identifier is required.");

  if (env.NODE_ENV === "production") {
    const redisLimiter = await getRedisLimiter(policy, config, env);
    if (redisLimiter) {
      try {
        const results = await Promise.all(identifiers.map((identifier) => redisLimiter.limit(hashKey(identifier))));
        const denied = results.find((result) => !result.success);
        const remaining = Math.min(...results.map((result) => Math.max(0, result.remaining)));
        const reset = Math.max(...results.map((result) => result.reset));
        if (denied) return { allowed: false, remaining: 0, reset, limit: config.max, reason: "rate_limited" };
        return { allowed: true, remaining, reset, limit: config.max };
      } catch (error) {
        logger.warn("rate_limit.redis_unavailable", { policy, error: error instanceof Error ? error.message : "unknown" });
        // Fall through to the shared Neon counter. Never use per-instance
        // memory buckets as the production fallback.
      }
    }
  }

  if (env.NODE_ENV !== "production") {
    for (const identifier of identifiers) {
      const result = localLimit(identifier, config);
      if (!result.allowed) return result;
    }
    return { allowed: true, remaining: config.max, reset: Date.now() + config.windowSeconds * 1000, limit: config.max };
  }

  const resetFallback = Date.now() + config.windowSeconds * 1000;
  try {
    const database = await getNeonDatabase();
    const { rateLimitBuckets } = await import("../db/schema.ts");
    const { sql } = await import("drizzle-orm");
    let remaining = config.max;
    let reset = resetFallback;
    for (const identifier of identifiers) {
      const now = new Date();
      const nextReset = new Date(now.getTime() + config.windowSeconds * 1000);
      const bucketKey = hashKey(identifier);
      const nowIso = now.toISOString();
      const nextResetIso = nextReset.toISOString();
      const [bucket] = await database.insert(rateLimitBuckets).values({
        bucketKey,
        count: 1,
        resetAt: sql`${nextResetIso}::timestamptz`,
      }).onConflictDoUpdate({
        target: rateLimitBuckets.bucketKey,
        set: {
          count: sql`CASE WHEN ${rateLimitBuckets.resetAt} <= ${nowIso}::timestamptz THEN 1 ELSE ${rateLimitBuckets.count} + 1 END`,
          resetAt: sql`CASE WHEN ${rateLimitBuckets.resetAt} <= ${nowIso}::timestamptz THEN ${nextResetIso}::timestamptz ELSE ${rateLimitBuckets.resetAt} END`,
          updatedAt: sql`${nowIso}::timestamptz`,
        },
      }).returning({ count: rateLimitBuckets.count, resetAt: rateLimitBuckets.resetAt });
      if (!bucket) throw new Error("Neon rate-limit upsert returned no row");
      reset = bucket.resetAt.getTime();
      remaining = Math.min(remaining, Math.max(0, config.max - bucket.count));
      if (bucket.count > config.max) {
        return { allowed: false, remaining: 0, reset, limit: config.max, reason: "rate_limited" };
      }
    }
    return { allowed: true, remaining, reset, limit: config.max };
  } catch (error) {
    const cause = error && typeof error === "object" ? (error as { cause?: unknown }).cause : undefined;
    const dbError = cause && typeof cause === "object" ? cause as { code?: unknown; message?: unknown; detail?: unknown } : null;
    console.warn("Neon rate limiter unavailable", {
      policy,
      code: typeof dbError?.code === "string" ? dbError.code : undefined,
      reason: error instanceof Error ? error.message.split("\n")[0].slice(0, 240) : "unknown",
      databaseMessage: typeof dbError?.message === "string" ? dbError.message.slice(0, 240) : undefined,
      detail: typeof dbError?.detail === "string" ? dbError.detail.slice(0, 240) : undefined,
    });
    if (config.failureMode === "fail_closed") {
      return { allowed: false, remaining: 0, reset: resetFallback, limit: config.max, reason: "unavailable" };
    }
    return { allowed: true, remaining: config.max, reset: resetFallback, limit: config.max, degraded: true };
  }
}

export function rateLimitResponse(result: RateLimitResult): Response {
  const unavailable = !result.allowed && result.reason === "unavailable";
  const retryAfter = Math.max(1, Math.ceil((result.reset - Date.now()) / 1000));
  return Response.json({
    error: {
      code: unavailable ? "RATE_LIMITER_UNAVAILABLE" : "RATE_LIMITED",
      message: unavailable ? "Request protection is temporarily unavailable. Please try again shortly." : "Too many requests. Please retry later.",
    },
  }, {
    status: unavailable ? 503 : 429,
    headers: {
      "Retry-After": String(retryAfter),
      "Cache-Control": "no-store",
      "X-RateLimit-Limit": String(result.limit),
      "X-RateLimit-Remaining": "0",
      "X-RateLimit-Reset": String(Math.ceil(result.reset / 1000)),
    },
  });
}

export function getBetterAuthSecondaryStorage() {
  async function withStorage<T>(operation: (database: Awaited<ReturnType<typeof getNeonDatabase>>) => Promise<T>, fallback: () => Promise<T>): Promise<T> {
    try {
      return await operation(await getNeonDatabase());
    } catch (error) {
      if (process.env.NODE_ENV === "production") throw error;
      return fallback();
    }
  }

  return {
    get: async (key: string): Promise<string | null> => withStorage(async (database) => {
      const { authSecondaryStorage } = await import("@/db/schema");
      const { and, eq } = await import("drizzle-orm");
      const [row] = await database.select({ value: authSecondaryStorage.value, expiresAt: authSecondaryStorage.expiresAt })
        .from(authSecondaryStorage).where(eq(authSecondaryStorage.key, key)).limit(1);
      if (!row) return null;
      if (row.expiresAt && row.expiresAt <= new Date()) {
        await database.delete(authSecondaryStorage).where(and(eq(authSecondaryStorage.key, key), eq(authSecondaryStorage.value, row.value)));
        return null;
      }
      return row.value;
    }, async () => {
      const row = localAuthStorage.get(key);
      if (!row || (row.expiresAt !== null && row.expiresAt <= Date.now())) { localAuthStorage.delete(key); return null; }
      return row.value;
    }),
    getAndDelete: async (key: string): Promise<string | null> => withStorage(async (database) => {
      const { authSecondaryStorage } = await import("@/db/schema");
      const { eq } = await import("drizzle-orm");
      const [row] = await database.delete(authSecondaryStorage).where(eq(authSecondaryStorage.key, key)).returning({ value: authSecondaryStorage.value, expiresAt: authSecondaryStorage.expiresAt });
      return row && (!row.expiresAt || row.expiresAt > new Date()) ? row.value : null;
    }, async () => {
      const row = localAuthStorage.get(key); localAuthStorage.delete(key);
      return row && (row.expiresAt === null || row.expiresAt > Date.now()) ? row.value : null;
    }),
    increment: async (key: string, ttl: number): Promise<number> => withStorage(async (database) => {
      const { authSecondaryStorage } = await import("@/db/schema");
      const { sql } = await import("drizzle-orm");
      const now = new Date();
      const expiresAt = new Date(now.getTime() + Math.max(1, Math.floor(ttl)) * 1000);
      const nowIso = now.toISOString();
      const expiresAtIso = expiresAt.toISOString();
      const [row] = await database.insert(authSecondaryStorage).values({
        key, value: "1", expiresAt: sql`${expiresAtIso}::timestamptz`,
      }).onConflictDoUpdate({
          target: authSecondaryStorage.key,
          set: {
            value: sql`CASE WHEN ${authSecondaryStorage.expiresAt} IS NOT NULL AND ${authSecondaryStorage.expiresAt} <= ${nowIso}::timestamptz THEN '1' ELSE (CAST(${authSecondaryStorage.value} AS integer) + 1)::text END`,
            expiresAt: sql`CASE WHEN ${authSecondaryStorage.expiresAt} IS NOT NULL AND ${authSecondaryStorage.expiresAt} <= ${nowIso}::timestamptz THEN ${expiresAtIso}::timestamptz ELSE ${authSecondaryStorage.expiresAt} END`,
            updatedAt: sql`${nowIso}::timestamptz`,
          },
        }).returning({ value: authSecondaryStorage.value });
      return Number(row?.value ?? 0);
    }, async () => {
      const now = Date.now(); const row = localAuthStorage.get(key);
      const count = row && (row.expiresAt === null || row.expiresAt > now) ? Number(row.value) + 1 : 1;
      localAuthStorage.set(key, { value: String(count), expiresAt: now + Math.max(1, Math.floor(ttl)) * 1000 });
      return count;
    }),
    set: async (key: string, value: string, ttl?: number): Promise<void> => withStorage(async (database) => {
      const { authSecondaryStorage } = await import("@/db/schema");
      const { sql } = await import("drizzle-orm");
      const now = new Date();
      const expiresAt = typeof ttl === "number" && Number.isFinite(ttl) && ttl > 0 ? new Date(now.getTime() + Math.ceil(ttl) * 1000) : null;
      const expiresAtValue = expiresAt ? sql`${expiresAt.toISOString()}::timestamptz` : null;
      await database.insert(authSecondaryStorage).values({ key, value, expiresAt: expiresAtValue })
        .onConflictDoUpdate({
          target: authSecondaryStorage.key,
          set: { value, expiresAt: expiresAtValue, updatedAt: sql`${now.toISOString()}::timestamptz` },
        });
    }, async () => {
      const expiresAt = typeof ttl === "number" && Number.isFinite(ttl) && ttl > 0 ? Date.now() + Math.ceil(ttl) * 1000 : null;
      localAuthStorage.set(key, { value, expiresAt });
    }),
    delete: async (key: string): Promise<void> => withStorage(async (database) => {
      const { authSecondaryStorage } = await import("@/db/schema");
      const { eq } = await import("drizzle-orm");
      await database.delete(authSecondaryStorage).where(eq(authSecondaryStorage.key, key));
    }, async () => { localAuthStorage.delete(key); }),
  };
}
