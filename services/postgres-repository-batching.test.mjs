import assert from "node:assert/strict";
import test from "node:test";
import { loadRowsByIds } from "../repositories/batch-load.ts";

test("repository batch loader queries once for all distinct parent IDs", async () => {
  const ids = [...Array.from({ length: 60 }, (_, index) => `university-${index}`), "university-0"];
  const calls = [];
  const rows = await loadRowsByIds(ids, async (batchIds) => {
    calls.push(batchIds);
    return batchIds.map((id) => ({ id }));
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].length, 60);
  assert.equal(rows.length, 60);
});

test("repository batch loader avoids querying for an empty ID set", async () => {
  let calls = 0;
  const rows = await loadRowsByIds([], async () => {
    calls += 1;
    return [];
  });

  assert.equal(calls, 0);
  assert.deepEqual(rows, []);
});
