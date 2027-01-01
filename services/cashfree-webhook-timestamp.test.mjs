import test from "node:test";
import assert from "node:assert/strict";
import { isCashfreeWebhookTimestampFresh } from "../lib/cashfree-webhook-timestamp.ts";

test("accepts webhook timestamps within five minutes and rejects replays", () => {
  const now = 1_750_000_000_000;
  assert.equal(isCashfreeWebhookTimestampFresh(String(now), now), true);
  assert.equal(isCashfreeWebhookTimestampFresh(String(now - 5 * 60_000), now), true);
  assert.equal(isCashfreeWebhookTimestampFresh(String(now - 5 * 60_000 - 1), now), false);
  assert.equal(isCashfreeWebhookTimestampFresh(String(now + 5 * 60_000 + 1), now), false);
  assert.equal(isCashfreeWebhookTimestampFresh("not-a-timestamp", now), false);
});
