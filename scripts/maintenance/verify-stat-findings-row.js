#!/usr/bin/env node
/**
 * 検証の記録（docs/knowledge/stat-findings.md）の新しい行が、数字を出さずに「言えない」で終わらないことを守る。
 *
 * 決まりは docs/knowledge/number-wording.md「検証の結論の段」。過去の事実は関門を通らなくても出す（オーナー 2026-12-27・12-29）。
 * 「言えない」「合わない」等と書く行にだけ、値と件数を求める。
 * 理由（逆だった・小さい・件数が足りない・測っていない）は言い方が多く、数字のある行まで落とすので、求めず文で促すだけにする。
 * 厳しすぎるかの判断はしない。
 * 見るのは日付が SINCE 以降の行と、日付の無い行だけ（前からの行は落とさない）。
 *
 * 使い方: node scripts/maintenance/verify-stat-findings-row.js
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** この検査を足した日。これより前の行は見ない */
const SINCE = "2026-12-29";
const FILE = "docs/knowledge/stat-findings.md";
const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const NEGATIVE =
  /言えない|合わない|判定不能|判定できない|効かない|上積みなし|差なし|差[がは](?:見え|出|確認でき)?ない|確認できない|(?:黒|灰)[）」]/;
const VALUE = /\d\s*(?:%|％|pt|ポイント|秒|倍)|[−+-]?0\.\d+/;
const COUNT = /\d\s*万?\s*(?:R|走|件|艇|人|節|レース|組|対|本|回)/;
/** 1行に足りない物の名を返す。否定の語が無い行・箇条書きでない行は空 */
export function missingParts(line) {
  if (!/^\s*- /.test(line) || !NEGATIVE.test(line)) return [];
  return [
    ["値（% ・pt・秒など）", VALUE],
    ["件数（R・走など）", COUNT],
  ]
    .filter(([, re]) => !re.test(line))
    .map(([name]) => name);
}

/** 見る行か。行の中のいちばん新しい日付が SINCE 以降、または日付が無い */
export const isNewRow = (line) => {
  const dates = line.match(/20\d\d-\d\d-\d\d/g);
  return dates === null || dates.sort().at(-1) >= SINCE;
};

const failures = [];
const same = (label, actual, expected) => {
  if (JSON.stringify(actual) !== JSON.stringify(expected))
    failures.push(`${label}: 実際 ${JSON.stringify(actual)}`);
};
same(
  "数字の無い否定は、値も件数も足りない",
  missingParts("- チルトは判定不能、当日体重は上積みなし（2026-10-11）").length,
  2,
);
same(
  "値と件数があれば通す",
  missingParts(
    "- 初日の1号艇の1着は 52.8% 対 52.4%（42万R）。差は小さいので言えない",
  ),
  [],
);
same(
  "件数だけ無い行は件数を挙げる",
  missingParts("- 差が見えない。+0.1pt").length,
  1,
);
same("否定の無い行は見ない", missingParts("- 展示の書き換えは無かった"), []);
same("箇条書きでない行は見ない", missingParts("言えない"), []);
same("この日からの行は見る", isNewRow("- 差なし（2026-12-29）"), true);
same("前からの行は見ない", isNewRow("- 差なし（2026-12-28）"), false);
same("日付の無い行は見る", isNewRow("- 差なし"), true);

const rows = readFileSync(path.join(ROOT, FILE), "utf8").split("\n");
if (rows.filter((l) => l.startsWith("- ")).length < 100)
  failures.push(`${FILE} の行が読めていない（形が変わった）`);
for (const line of rows.filter(isNewRow)) {
  const missing = missingParts(line);
  if (missing.length > 0)
    failures.push(
      `${FILE} の行に無い物: ${missing.join("、")}\n    ${line.slice(0, 120)}`,
    );
}

if (failures.length > 0) {
  console.error(
    "❌ 検証の記録は、過去の事実（値・件数）を出す。理由も「逆だった・小さい・件数が足りない・測っていない」のどれかで書く",
  );
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log("✅ 検証の記録の新しい行に、数字がある");
