// アナロジーの控え（Storage）の読みで、無いファイルの download が "{}" で返っても一覧で無いと確かめて控えなしにし、一覧に有れば読み直すこと（storageRules.js の cacheReadDecision）
/**
 * 2026-12-01、月が締まって 2026-10 の控えがまだ無いのに、download の "{}" のエラーを読みの失敗として throw し、
 * v16 の朝とイン崩れ注意度の夜が落ちた（#3857 の後戻り）。実の Storage には触らない。
 */
import assert from "node:assert/strict";
import { cacheReadDecision } from "../ml/analogy/storageRules.js";

const unknown = { name: "StorageUnknownError", message: "{}" };
const cases = [
  // 一覧で無いと確かめた → 控えなし（作り直す）
  [unknown, false, "missing"],
  // 一覧をまだ見ていない・一覧に有る → 読み直す（「無い」にしない）
  [unknown, undefined, "retry"],
  [unknown, true, "retry"],
  // 404 と分かるものは一覧を見ずに控えなし
  [
    { status: 400, statusCode: "404", message: "Object not found" },
    undefined,
    "missing",
  ],
  [{ status: 404, message: "x" }, true, "missing"],
  // 通信・5xx は一覧に有れば読み直し、無ければ控えなし
  [{ status: 503, message: "Service Unavailable" }, true, "retry"],
  [{ message: "fetch failed" }, undefined, "retry"],
  [{ status: 500, message: "Internal Server Error" }, false, "missing"],
];
for (const [err, listed, want] of cases) {
  assert.equal(
    cacheReadDecision(err, listed),
    want,
    `${JSON.stringify(err)} listed=${listed}`,
  );
}
console.log(`OK: 控えの読みの失敗の扱い ${cases.length} 件`);
