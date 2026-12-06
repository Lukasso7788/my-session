import assert from "node:assert/strict";
import { test } from "node:test";
import { resendDailyLimit, selectRotationBatch } from "./dailyScheduleRotation.ts";

const member = (n) => ({
  userId: `user-${String(n).padStart(3, "0")}`,
  createdAt: new Date(Date.UTC(2026, 0, 1) + n * 60_000).toISOString(),
});
const ids = (batch) => batch.map((m) => m.userId);

test("first run starts at the oldest signups", () => {
  const members = Array.from({ length: 250 }, (_, i) => member(i)).reverse();
  const batch = selectRotationBatch(members, null, 100);
  assert.equal(batch.length, 100);
  assert.equal(batch[0].userId, "user-000");
  assert.equal(batch[99].userId, "user-099");
});

test("each day continues after the last user emailed and wraps around", () => {
  const members = Array.from({ length: 250 }, (_, i) => member(i));
  const day2 = selectRotationBatch(members, member(99), 100);
  assert.deepEqual([day2[0].userId, day2[99].userId], ["user-100", "user-199"]);

  const day3 = selectRotationBatch(members, member(199), 100);
  assert.equal(day3.length, 100);
  assert.deepEqual(ids(day3.slice(0, 50)), ids(members.slice(200, 250)));
  assert.deepEqual(ids(day3.slice(50)), ids(members.slice(0, 50)));
});

test("a cursor user who left the audience still advances by signup time", () => {
  const members = Array.from({ length: 10 }, (_, i) => member(i)).filter((m) => m.userId !== "user-004");
  const batch = selectRotationBatch(members, member(4), 3);
  assert.deepEqual(ids(batch), ["user-005", "user-006", "user-007"]);
});

test("never repeats a person inside one batch when the audience is small", () => {
  const members = Array.from({ length: 7 }, (_, i) => member(i));
  const batch = selectRotationBatch(members, member(5), 100);
  assert.equal(batch.length, 7);
  assert.equal(new Set(ids(batch)).size, 7);
  assert.equal(batch[0].userId, "user-006");
});

test("users without a signup time are placed last instead of dropped", () => {
  const members = [{ userId: "no-date", createdAt: null }, member(1), member(2)];
  assert.deepEqual(ids(selectRotationBatch(members, null, 3)), ["user-001", "user-002", "no-date"]);
});

test("daily limit stays within the Resend free allowance", () => {
  assert.equal(resendDailyLimit(undefined), 100);
  assert.equal(resendDailyLimit("40"), 40);
  assert.equal(resendDailyLimit("500"), 100);
  assert.equal(resendDailyLimit("0"), 100);
  assert.equal(resendDailyLimit("-3"), 100);
  assert.equal(resendDailyLimit("abc"), 100);
});
