import assert from "node:assert/strict";
import test from "node:test";
import { getConfiguredAcademicYear, verifyCronBearer } from "../lib/cron-auth.ts";

test("cron bearer verification distinguishes valid credentials and missing configuration", () => {
  const valid = new Request("https://admitos.example.test/api/cron", {
    headers: { authorization: "Bearer cron-secret" },
  });
  const invalid = new Request("https://admitos.example.test/api/cron", {
    headers: { authorization: "Bearer wrong" },
  });
  assert.equal(verifyCronBearer(valid, "cron-secret"), true);
  assert.equal(verifyCronBearer(invalid, "cron-secret"), false);
  assert.equal(verifyCronBearer(valid, ""), null);
});

test("academic year configuration must describe consecutive years", () => {
  assert.equal(getConfiguredAcademicYear({ ADMITOS_ACADEMIC_YEAR: "2028/29" }), "2028/29");
  assert.throws(() => getConfiguredAcademicYear({ ADMITOS_ACADEMIC_YEAR: "2028/31" }));
});
