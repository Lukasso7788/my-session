import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { missingResendEnvironment, sendResendBatch } from "./resend.ts";

const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };

beforeEach(() => {
  process.env.RESEND_API_KEY = "re_test_secret";
  process.env.RESEND_DAILY_SCHEDULE_FROM = "MySession <hello@mysession.club>";
  delete process.env.RESEND_FROM_EMAIL;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  process.env = { ...originalEnv };
});

const email = (to) => ({ to, subject: "Today on MySession", html: "<p>Hi</p>", text: "Hi", replyTo: "yaroslav@mysession.club" });

test("reports which Resend settings are missing", () => {
  delete process.env.RESEND_API_KEY;
  delete process.env.RESEND_DAILY_SCHEDULE_FROM;
  assert.deepEqual(missingResendEnvironment(), ["RESEND_API_KEY", "RESEND_DAILY_SCHEDULE_FROM or RESEND_FROM_EMAIL"]);
  process.env.RESEND_API_KEY = "re_x";
  process.env.RESEND_FROM_EMAIL = "hello@mysession.club";
  assert.deepEqual(missingResendEnvironment(), []);
});

test("sends one batch request with the idempotency key and returns ids in order", async () => {
  let call;
  globalThis.fetch = async (url, init) => {
    call = { url: String(url), init };
    return new Response(JSON.stringify({ data: [{ id: "id-a" }, { id: "id-b" }] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  const ids = await sendResendBatch([email("a@example.com"), email("b@example.com")], "daily-key");
  assert.deepEqual(ids, ["id-a", "id-b"]);
  assert.match(call.url, /\/emails\/batch$/);
  const headers = new Headers(call.init.headers);
  assert.equal(headers.get("idempotency-key"), "daily-key");
  const payload = JSON.parse(call.init.body);
  assert.equal(payload.length, 2);
  assert.equal(payload[0].from, "MySession <hello@mysession.club>");
  assert.deepEqual(payload[1].to, ["b@example.com"]);
});

test("throws a sanitized error when Resend rejects the batch", async () => {
  globalThis.fetch = async () => new Response(
    JSON.stringify({ name: "daily_quota_exceeded", message: "quota re_test_secret", statusCode: 429 }),
    { status: 429, headers: { "content-type": "application/json" } },
  );
  await assert.rejects(sendResendBatch([email("a@example.com")], "k"), (error) => {
    assert.match(error.message, /^resend_send_failed:/);
    assert.doesNotMatch(error.message, /re_test_secret/);
    return true;
  });
});

test("refuses to send without configuration or above 100 emails", async () => {
  await assert.rejects(sendResendBatch(Array.from({ length: 101 }, (_, i) => email(`${i}@example.com`)), "k"), /resend_batch_too_large/);
  delete process.env.RESEND_API_KEY;
  await assert.rejects(sendResendBatch([email("a@example.com")], "k"), /missing_resend_env/);
});
