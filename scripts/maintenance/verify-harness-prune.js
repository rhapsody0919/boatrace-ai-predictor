#!/usr/bin/env node
/**
 * 規則の文書の削りが30日以上ないことを session-start-check が出すことを守る。
 * 対象: scripts/maintenance/content-ops-checks/check-harness-prune.js
 * 時刻は固定の値を渡し、今の時刻に依らない。
 */
import {
  checkHarnessPrune,
  judgeHarnessPrune,
  latestPruneDate,
  ruleFileStats,
} from "./content-ops-checks/check-harness-prune.js";

const failures = [];
const check = (name, actual, expected) => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(`${name}: 期待 ${JSON.stringify(expected)} 実際 ${JSON.stringify(actual)}`);
  }
};

check("最も新しい削りの日を取る", latestPruneDate(["# a\n削りの日: 2026-12-22（案）", "削りの日: 2027-01-05"]), "2027-01-05");
check("行頭でない語は読まない", latestPruneDate(["文書の頭の `削りの日: 2026-12-22` の行"]), null);
check("行・バイト・日付の行", ruleFileStats("x", "a（2026-12-01）\nb\n"), {
  file: "x",
  lines: 2,
  bytes: Buffer.byteLength("a（2026-12-01）\nb\n"),
  datedLines: 1,
});

const files = [ruleFileStats("x", "a\n")];
const at = (iso) => judgeHarnessPrune("2026-12-22", files, new Date(iso));
check("29日目は出さない", [at("2027-01-20T14:59:00Z").stale, at("2027-01-20T14:59:00Z").files], [false, undefined]);
check("JST の30日目から出す", [at("2027-01-20T15:00:00Z").stale, at("2027-01-20T15:00:00Z").files], [true, files]);
check("日が読めなければ判定しない", judgeHarnessPrune(null, files).stale, null);

const real = await checkHarnessPrune(new Date("2027-06-01T00:00:00Z"));
check("今のリポジトリで読める", [real.error, real.stale, real.files.length], [undefined, true, 3]);

if (failures.length) {
  console.error(`NG: 規則の文書の削りの古さの判定が期待どおりでない\n  - ${failures.join("\n  - ")}`);
  process.exit(1);
}
console.log("OK: 規則の文書の削りの古さ（session-start-check の harnessPrune）");
