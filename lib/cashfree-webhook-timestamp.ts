const REPLAY_WINDOW_MS = 5 * 60 * 1000;

export function isCashfreeWebhookTimestampFresh(timestamp: string, now = Date.now()): boolean {
  if (!timestamp || timestamp.length > 100) return false;
  const numeric = /^\d{1,13}$/.test(timestamp) ? Number(timestamp) : Number.NaN;
  const timestampMs = Number.isFinite(numeric)
    ? numeric < 100_000_000_000 ? numeric * 1000 : numeric
    : Date.parse(timestamp);
  return Number.isFinite(timestampMs) && Math.abs(now - timestampMs) <= REPLAY_WINDOW_MS;
}
