import test from "node:test";
import assert from "node:assert/strict";
import { encodeMimeSubject, sanitizeEmailAddress, sanitizeHeaderValue, sanitizeMessageId, sanitizeReferences } from "../lib/mail-headers.ts";
import { resolvePricingCountryCode } from "../lib/pricing-country.ts";
import { validateApplicationCopilotDraftState } from "./copilot-draft-validation.ts";

test("MIME header values strip CR/LF and control characters", () => {
  assert.equal(sanitizeHeaderValue("Hello\r\nBcc: attacker@example.com"), "Hello Bcc: attacker@example.com");
  assert.equal(sanitizeHeaderValue("x\u0000y"), "x y");
});
test("recipient and message identifiers are strictly validated", () => {
  assert.equal(sanitizeEmailAddress("student@example.edu"), "student@example.edu");
  assert.equal(sanitizeEmailAddress("student@example.edu\r\nBcc:bad@example.com"), "");
  assert.equal(sanitizeMessageId("<abc@example.edu>"), "<abc@example.edu>");
  assert.equal(sanitizeMessageId("abc@example.edu\r\nBcc:x"), "");
});
test("references keep only valid bounded Message-ID tokens", () => {
  assert.equal(sanitizeReferences("<a@example.edu> <bad> <b@example.edu>"), "<a@example.edu> <b@example.edu>");
});
test("non-ASCII subjects use RFC 2047 encoded words", () => {
  assert.equal(encodeMimeSubject("Admission – आवेदन"), `=?UTF-8?B?${Buffer.from("Admission – आवेदन").toString("base64")}?=`);
  assert.equal(encodeMimeSubject("Hello"), "Hello");
});
test("pricing country only trusts a valid Vercel country header", () => {
  assert.equal(resolvePricingCountryCode(new Headers({ "x-vercel-ip-country": "gb", "cf-ipcountry": "IN" })), "GB");
  assert.equal(resolvePricingCountryCode(new Headers({ "cf-ipcountry": "IN" })), null);
  assert.equal(resolvePricingCountryCode(new Headers({ "x-vercel-ip-country": "XX1" })), null);
});
test("copilot draft validates item schemas and rejects unexpected payload keys", () => {
  assert.notEqual(validateApplicationCopilotDraftState({ fields: [], documents: [], requirements: [], writtenAnswers: [], readinessState: "READY_FOR_SUBMISSION", humanReviewed: true }), null);
  assert.equal(validateApplicationCopilotDraftState({ fields: [{ id: "incomplete" }], documents: [], requirements: [], writtenAnswers: [], readinessState: "DRAFT", humanReviewed: false }), null);
  assert.equal(validateApplicationCopilotDraftState({ fields: [], documents: [], requirements: [], writtenAnswers: [], readinessState: "DRAFT", humanReviewed: false, extra: true }), null);
});
