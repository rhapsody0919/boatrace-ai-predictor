#!/usr/bin/env node
/**
 * 検証の記録（docs/knowledge/stat-findings.md）の新しい行が、数字を出さずに「言えない」で終わらないことを守る。
 *
 * 決まりは docs/knowledge/number-wording.md「検証の結論の段」。過去の事実は関門を通らなくても出す（オーナー 2026-12-27・12-29）。
 * 「言えない」「合わない」等と書く行にだけ、値と件数を求める。
 * 理由（逆だった・小さい・件数が足りない・測っていない）は言い方が多く、数字のある行まで落とすので、求めず文で促すだけにする。
 * 厳しすぎるかの判断はしない。p 値や幅だけの行も「値あり」として通る（限界）。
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
/** 結論を否定で終える語。1語ずつ下の試験の例になる */
const NEGATIVES = [
  "言えない",
  "合わない",
  "判定不能",
  "判定できない",
  "判断できない",
  "結論は出せない",
  "効かない",
  "効果なし",
  "上積みなし",
  "支持されない",
  "有意でない",
  "確認できない",
  "差なし",
  "差がない",
  "差が無い",
  "差が見えない",
  "差は見えない",
  "（黒）",
  "「灰」",
];
const VALUE = /\d\s*(?:%|％|pt|ポイント|秒|倍)|[−+-]?0\.\d+/;
const COUNT = /\d\s*万?\s*(?:R|走|件|艇|人|節|レース|組|対|本|回)/;
/** 1行に足りない物の名を返す。否定の語が無い行・箇条書きでない行は空 */
export function missingParts(line) {
  if (!/^\s*- /.test(line) || !NEGATIVES.some((w) => line.includes(w)))
    return [];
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

/** 記録の全文から、見る行のうち値か件数が無い行を挙げる */
export const rowFailures = (text) =>
  text
    .split("\n")
    .filter(isNewRow)
    .map((line) => ({ line, missing: missingParts(line) }))
    .filter(({ missing }) => missing.length > 0)
    .map(
      ({ line, missing }) =>
        `${FILE} の行に無い物: ${missing.join("、")}\n    ${line.slice(0, 120)}`,
    );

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

for (const word of NEGATIVES)
  same(`「${word}」だけの行は挙げる`, missingParts(`- 風は${word}`).length, 2);
same(
  "全文から、悪い行だけを挙げる",
  rowFailures(
    "# 題\n- 差なし（2026-12-28）\n- 風は判定不能（2026-12-29）\n- 12.8% 対 15.3%（9万R）で差は小さく言えない（2026-12-29）",
  ).length,
  1,
);

const text = readFileSync(path.join(ROOT, FILE), "utf8");
if (text.split("\n").filter((l) => l.startsWith("- ")).length < 100)
  failures.push(`${FILE} の行が読めていない（形が変わった）`);
failures.push(...rowFailures(text));

if (failures.length > 0) {
  console.error(
    "❌ 検証の記録は、過去の事実（値・件数）を出す。理由も「逆だった・小さい・件数が足りない・測っていない」のどれかで書く",
  );
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log("✅ 検証の記録の新しい行に、数字がある");
