import "server-only";
import { getSharedRedis } from "@/lib/redis";
import { logger } from "@/lib/logger";

type CircuitOptions = {
  failureThreshold?: number;
  failureWindowSeconds?: number;
  openSeconds?: number;
};

export async function withCircuitBreaker<T>(
  service: string,
  operation: () => Promise<T>,
  options: CircuitOptions = {},
): Promise<T> {
  const safeService = service.replace(/[^a-zA-Z0-9:_-]/g, "-").slice(0, 80);
  const threshold = Math.max(2, Math.min(20, options.failureThreshold ?? 5));
  const failureWindow = Math.max(10, Math.min(600, options.failureWindowSeconds ?? 60));
  const openSeconds = Math.max(5, Math.min(300, options.openSeconds ?? 30));
  const redis = getSharedRedis();
  if (!redis) return operation();

  const openKey = "admitos:circuit:" + safeService + ":open";
  const failureKey = "admitos:circuit:" + safeService + ":failures";
  try {
    if (await redis.get(openKey)) throw new Error("Service circuit is open; retry after cooldown.");
  } catch (error) {
    if (error instanceof Error && error.message.includes("circuit is open")) throw error;
    logger.warn("circuit_breaker.state_unavailable", { service: safeService });
    return operation();
  }

  try {
    const result = await operation();
    try {
      await Promise.all([redis.del(failureKey), redis.del(openKey)]);
    } catch (error) {
      logger.warn("circuit_breaker.reset_failed", { service: safeService });
    }
    return result;
  } catch (error) {
    try {
      const failures = await redis.incr(failureKey);
      if (failures === 1) await redis.expire(failureKey, failureWindow);
      if (failures >= threshold) {
        await redis.set(openKey, "1", { ex: openSeconds });
        logger.warn("circuit_breaker.opened", { service: safeService, failures, openSeconds });
      }
    } catch {
      logger.warn("circuit_breaker.failure_count_unavailable", { service: safeService });
    }
    throw error;
  }
}
