import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const js = ts.transpileModule(readFileSync(new URL("../src/lib/signupTrial.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

const link = "12345678-1234-4567-8abc-123456789abc";
const receipt = "00000000-0000-4000-8000-000000000003";
function browser() {
  const store = new Map();
  const calls = [];
  let cookie = "";
  let offline = false;
  const sdk = {
    withTimeout: async promise => promise,
    supabase: {
      rpc: async (name, params) => {
        calls.push({ name, ...params });
        if (offline) throw new Error("offline");
        if (name === "visit_trial_link") return { data: params.p_link === link ? { receipt, months: 3 } : null };
        if (name === "claim_trial_link") return { data: "granted" };
        throw Error(name);
      },
    },
  };
  return {
    calls, store,
    offline(value) { offline = value; },
    open(search = "", pathname = "/") {
      const exports = {};
      runInNewContext(js, {
        require: () => sdk, exports, URL, URLSearchParams,
        location: { hostname: "mysession.club", protocol: "https:", pathname, search },
        localStorage: { getItem: k => store.get(k), setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) },
        document: { get cookie() { return cookie; }, set cookie(v) { cookie = v.split(";")[0]; } },
      });
      return exports;
    },
  };
}

test("the same trial lands on the schedule, registration, or any room", () => {
  const { trialUrl } = browser().open();
  assert.equal(trialUrl(link), "https://mysession.club/sessions?trial=" + link);
  assert.equal(trialUrl(link, "/register"), "https://mysession.club/register?trial=" + link);
  assert.equal(trialUrl(link, "255"), "https://mysession.club/255?trial=" + link);
  assert.equal(trialUrl(link, "/2"), "https://mysession.club/2?trial=" + link);
  assert.equal(trialUrl(link, "https://mysession.club/deep-work/?ref=campus&trial=old#start"),
    "https://mysession.club/deep-work?ref=campus&trial=" + link + "#start");
  assert.equal(trialUrl(link, "/room-livekit/" + receipt), "https://mysession.club/room-livekit/" + receipt + "?trial=" + link);
  for (const invalid of ["", "https://mysession.club.evil.example/255", "//evil.example", "javascript:alert(1)", "/room-livekit/42/more"]) {
    assert.equal(trialUrl(link, invalid), "");
  }
});

test("a guest can browse the schedule or a room and register later using the verified duration", async () => {
  for (const path of ["/sessions?tab=group", "/255", "/room-livekit/" + receipt, "/deep-work"]) {
    const b = browser();
    const url = new URL(b.open().trialUrl(link, path));
    url.searchParams.set("months", "36");
    const page = b.open(url.search, url.pathname);
    assert.equal((await page.getInvitation()).months, 3);
    assert.equal((await page.signupTrialMetadata()).signup_trial_receipt, receipt);
    const later = b.open("", "/register");
    assert.equal((await later.signupTrialMetadata()).signup_trial_receipt, receipt);
    assert.equal(b.calls.length, 1);
    assert.equal(await b.open().claimSignupTrial(null), "granted");
    assert.equal(b.calls[1].p_receipt, receipt);
  }
});

test("a later OAuth signup uses the original receipt even after local storage is cleared", async () => {
  const b = browser();
  const first = b.open("?trial=" + link + "&months=36");
  assert.equal((await first.getInvitation()).months, 3);
  b.store.clear();
  const callback = b.open();
  assert.equal(await callback.claimSignupTrial(undefined), "granted");
  assert.equal(b.calls[1].p_receipt, receipt);
  assert.equal(await b.open().getInvitation(), null);
});

test("email verification can finish in another browser with the signup metadata", async () => {
  const b = browser();
  await b.open("?trial=" + link).getInvitation();
  const metadata = await b.open().signupTrialMetadata();
  const second = browser();
  assert.equal(await second.open().claimSignupTrial(metadata.signup_trial_receipt), "granted");
  assert.equal(second.calls[0].p_receipt, receipt);
  assert.equal(await second.open().claimSignupTrial(metadata.signup_trial_receipt), null);
});

test("a failed first visit and a failed claim can both be retried on a later visit", async () => {
  const b = browser();
  b.offline(true);
  await assert.rejects(b.open("?trial=" + link).getInvitation());
  b.offline(false);
  const later = b.open();
  assert.equal((await later.getInvitation()).months, 3);
  b.offline(true);
  await assert.rejects(later.claimSignupTrial(null));
  b.offline(false);
  assert.equal(await b.open().claimSignupTrial(null), "granted");
});

test("no RPC for an ordinary visit, and invalid links cannot replace a valid receipt", async () => {
  const b = browser();
  assert.equal(await b.open().claimSignupTrial(undefined), null);
  assert.equal(await b.open("?trial=invalid").getInvitation(), null);
  assert.equal(b.calls.length, 0);
  await b.open("?trial=" + link).getInvitation();
  assert.equal((await b.open("?trial=" + receipt).getInvitation()).receipt, receipt);
});
