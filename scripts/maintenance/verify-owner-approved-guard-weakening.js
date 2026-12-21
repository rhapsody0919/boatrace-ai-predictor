#!/usr/bin/env node
/**
 * OWNER_APPROVED=1 のときだけ guard-weakening の赤を通す判定（窓口 windowPrRules.js の classify・手元 guard-pr-merge.js の judgeChecks）を固定する。
 * ほかの check の赤は通さない・実行中は待たせる・印が無ければ今までどおり止める。外部接続なし（docs/operation/guard-weakening-unrequire-owner-steps.md）。
 */
import assert from "node:assert/strict";
import { classify, GUARD_BYPASS_NOTE } from "./windowPrRules.js";
import { hasOwnerApproved } from "./guardPrMergeOwnerApproved.js";
import { judgeChecks } from "./guardPrMergeChecks.js";

const base = { checks: [], mergeState: "CLEAN", files: ["src/pure/a.js"], patterns: [], texts: [] };
const chk = (guard, extra = []) => [
  { name: "verify", bucket: "pass" },
  { name: "guard-weakening", bucket: guard },
  ...extra,
];
const v = (o) => classify({ ...base, ...o });
const U = "UNSTABLE";

// window-pr.js（land）
assert.equal(v({ checks: chk("fail"), mergeState: U }).verdict, "red");
assert.equal(v({ checks: chk("fail"), mergeState: U, ownerApproved: false }).verdict, "red");
assert.deepEqual(v({ checks: chk("fail"), mergeState: U, ownerApproved: true }), { verdict: "ok", detail: GUARD_BYPASS_NOTE });
assert.deepEqual(v({ checks: chk("fail"), ownerApproved: true }), { verdict: "ok", detail: GUARD_BYPASS_NOTE });
assert.equal(v({ checks: chk("fail", [{ name: "e2e", bucket: "fail" }]), mergeState: U, ownerApproved: true }).verdict, "red");
assert.equal(v({ checks: chk("fail", [{ name: "verify", bucket: "fail" }]), ownerApproved: true }).verdict, "red");
assert.equal(v({ checks: chk("pending"), ownerApproved: true }).verdict, "pending");
assert.equal(v({ checks: chk("fail"), mergeState: "BLOCKED", ownerApproved: true }).verdict, "notclean");
assert.equal(v({ checks: chk("fail"), mergeState: "DIRTY", ownerApproved: true }).verdict, "conflict");
assert.deepEqual(v({ checks: chk("pass"), ownerApproved: true }), { verdict: "ok" });
assert.equal(v({ checks: chk("pass"), mergeState: U }).verdict, "notclean");

// guard-pr-merge.js（手元の関門）
const all = (guard, e2e = "SUCCESS") => [
  { name: "verify", state: "SUCCESS" },
  { name: "ml-tests", state: "SUCCESS" },
  { name: "e2e", state: e2e },
  ...(guard ? [{ name: "guard-weakening", state: guard }] : []),
];
assert.equal(judgeChecks("1", all("FAILURE"))?.decision, "deny");
assert.equal(judgeChecks("1", all("FAILURE"), { ownerApproved: true }), null);
assert.equal(judgeChecks("1", all("IN_PROGRESS"), { ownerApproved: true })?.decision, "ask");
assert.equal(judgeChecks("1", all(null), { ownerApproved: true })?.decision, "ask");
assert.equal(judgeChecks("1", [{ name: "verify", state: "FAILURE" }, ...all("FAILURE").slice(1)], { ownerApproved: true })?.decision, "deny");
assert.equal(judgeChecks("1", all("SUCCESS", "FAILURE"), { ownerApproved: true })?.decision, "ask");
const merge = "gh pr " + "merge 5 --squash";
assert.equal(hasOwnerApproved(`OWNER_APPROVED=1 ${merge}`), true);
assert.equal(hasOwnerApproved(`cd x && OWNER_APPROVED=1 ${merge}`), true);
assert.equal(hasOwnerApproved(merge), false);
assert.equal(hasOwnerApproved(`OWNER_APPROVED=10 ${merge}`), false);
assert.equal(hasOwnerApproved(`echo OWNER_APPROVED=1x ${merge}`), false);

console.log("verify-owner-approved-guard-weakening: OK");
