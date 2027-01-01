import test from "node:test";
import assert from "node:assert/strict";
import { parseDurationYears, parseTuition } from "../lib/budget-parsing.ts";

test("parses common currency tuition strings", () => {
  assert.deepEqual(parseTuition("$42,500/year"), { amount: 42500, currency: "USD" });
  assert.deepEqual(parseTuition("£28,000"), { amount: 28000, currency: "GBP" });
});

test("parses study durations in years and months", () => {
  assert.equal(parseDurationYears("2 years"), 2);
  assert.equal(parseDurationYears("18 months"), 1.5);
});
