import "server-only";
import { Redis } from "@upstash/redis";

let client: Redis | null | undefined;

export function getSharedRedis(env: Record<string, string | undefined> = process.env): Redis | null {
  if (client !== undefined) return client;
  const url = env.UPSTASH_REDIS_REST_URL?.trim();
  const token = env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) {
    client = null;
    return client;
  }
  try { client = new Redis({ url, token }); }
  catch { client = null; }
  return client;
}
