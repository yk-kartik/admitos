import assert from "node:assert/strict";
import test from "node:test";
import { isGenericCourseCandidateTitle } from "../lib/course-candidate-title.ts";

test("generic course catalogue headings are not accepted as course candidates", () => {
  assert.equal(isGenericCourseCandidateTitle("All undergraduate courses"), true);
  assert.equal(isGenericCourseCandidateTitle("All undergraduate courses in Biology"), false);
  assert.equal(isGenericCourseCandidateTitle("BSc Computer Science"), false);
});
