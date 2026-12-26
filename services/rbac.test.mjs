import test from "node:test";
import assert from "node:assert/strict";
import { getAdmitOSRole, hasMinimumRole } from "../lib/admin-roles.ts";

test("AdmitOS staff roles are hierarchical and case-insensitive", () => {
  const previous = {
    admin: process.env.ADMITOS_ADMIN_EMAILS,
    editor: process.env.ADMITOS_EDITOR_EMAILS,
    viewer: process.env.ADMITOS_VIEWER_EMAILS,
  };
  process.env.ADMITOS_ADMIN_EMAILS = "root@admitos.in";
  process.env.ADMITOS_EDITOR_EMAILS = "editor@admitos.in";
  process.env.ADMITOS_VIEWER_EMAILS = "viewer@admitos.in";
  try {
    assert.equal(getAdmitOSRole("ROOT@ADMITOS.IN"), "admin");
    assert.equal(getAdmitOSRole("editor@admitos.in"), "editor");
    assert.equal(getAdmitOSRole("viewer@admitos.in"), "viewer");
    assert.equal(getAdmitOSRole("student@admitos.in"), "student");
    assert.equal(hasMinimumRole("editor@admitos.in", "viewer"), true);
    assert.equal(hasMinimumRole("viewer@admitos.in", "editor"), false);
    assert.equal(hasMinimumRole("root@admitos.in", "admin"), true);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      const name = { admin: "ADMITOS_ADMIN_EMAILS", editor: "ADMITOS_EDITOR_EMAILS", viewer: "ADMITOS_VIEWER_EMAILS" }[key];
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});
