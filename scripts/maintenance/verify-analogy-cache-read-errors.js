// アナロジーの長期データの控え（Storage）の読みで、「その物が無い」だけを控えなしと扱い、通信・5xx・時間切れを「無い」にしないこと（scripts/ml/analogy/storageRules.js の isMissingObjectError）
/**
 * 2026-11-30 の v16 の朝のバッチは、実在する source/v3/kb_venue_days/2025-10.csv.gz の読みの一時の失敗を
 * 「ありません」と出して落ちた（readCache がエラーを全部 null にしていた）。実の Storage には触らない。
 */
import assert from "node:assert/strict";
import { isMissingObjectError } from "../ml/analogy/storageRules.js";

const cases = [
  [{ status: 400, statusCode: "404", message: "Object not found" }, true],
  [{ status: 404, message: "x" }, true],
  [{ status: 400, message: "not_found" }, true],
  [{ status: 500, statusCode: "500", message: "Internal Server Error" }, false],
  [{ status: 503, message: "Service Unavailable" }, false],
  [{ message: "fetch failed" }, false],
  [{ status: 0, message: "The operation was aborted due to timeout" }, false],
  [null, false],
];
for (const [err, want] of cases) {
  assert.equal(isMissingObjectError(err), want, JSON.stringify(err));
}
console.log(`OK: Storage の読みのエラーの振り分け ${cases.length} 件`);
