import "server-only";
import { getSharedRedis } from "@/lib/redis";
import { logger } from "@/lib/logger";

const localCache = new Map<string, { value: unknown; expiresAt: number }>();

export async function getOrSetCache<T>(key: string, ttlSeconds: number, loader: () => Promise<T>): Promise<{ value: T; cacheHit: boolean }> {
  const ttl = Math.max(1, Math.min(86_400, Math.floor(ttlSeconds)));
  const redis = getSharedRedis();
  if (redis) {
    try {
      const cached = await redis.get<T>(key);
      if (cached !== null && cached !== undefined) return { value: cached, cacheHit: true };
    } catch (error) {
      logger.warn("cache.read_failed", { key, error: error instanceof Error ? error.message : "unknown" });
    }
  } else if (process.env.NODE_ENV !== "production") {
    const cached = localCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return { value: cached.value as T, cacheHit: true };
    if (cached) localCache.delete(key);
  }

  const value = await loader();
  if (redis) {
    try { await redis.set(key, value, { ex: ttl }); }
    catch (error) { logger.warn("cache.write_failed", { key, error: error instanceof Error ? error.message : "unknown" }); }
  } else if (process.env.NODE_ENV !== "production") {
    localCache.set(key, { value, expiresAt: Date.now() + ttl * 1000 });
    if (localCache.size > 500) {
      const now = Date.now();
      for (const [cacheKey, entry] of localCache) if (entry.expiresAt <= now) localCache.delete(cacheKey);
    }
  }
  return { value, cacheHit: false };
}
