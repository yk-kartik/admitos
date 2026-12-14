import assert from "node:assert/strict";
import test from "node:test";
import { createOTPEmailSender } from "../lib/auth-email.ts";

function response(ok) {
  return { ok };
}

test("OTP sender delivers both sign-in and email-verification codes through Resend", async () => {
  const requests = [];
  const send = createOTPEmailSender({
    apiKey: "test-key",
    fetchImpl: async (url, init) => {
      requests.push({ url, init });
      return response(true);
    },
  });

  await send({ email: "student@example.edu", otp: "123456", type: "sign-in" });
  await send({ email: "student@example.edu", otp: "654321", type: "email-verification" });

  assert.equal(requests.length, 2);
  assert.equal(requests[0].url, "https://api.resend.com/emails");
  assert.equal(requests[0].init.headers.Authorization, "Bearer test-key");
  assert.equal(JSON.parse(requests[0].init.body).from, "Admitos <noreply@admitos.in>");
  assert.match(requests[0].init.body, /sign-in code/);
  assert.match(requests[1].init.body, /verification code/);
});

test("OTP sender supports an explicit sender override", async () => {
  let payload;
  const send = createOTPEmailSender({
    apiKey: "test-key",
    from: "Admitos Preview <preview@admitos.in>",
    fetchImpl: async (_url, init) => {
      payload = JSON.parse(init.body);
      return response(true);
    },
  });

  await send({ email: "student@example.edu", otp: "123456", type: "sign-in" });
  assert.equal(payload.from, "Admitos Preview <preview@admitos.in>");
});

test("OTP sender fails clearly when Resend is not configured or rejects delivery", async () => {
  await assert.rejects(
    createOTPEmailSender({ apiKey: "" })({ email: "student@example.edu", otp: "123456", type: "sign-in" }),
    /RESEND_API_KEY is not configured/,
  );
  await assert.rejects(
    createOTPEmailSender({ apiKey: "test-key", fetchImpl: async () => response(false) })({
      email: "student@example.edu",
      otp: "123456",
      type: "sign-in",
    }),
    /Resend email delivery failed/,
  );
});
