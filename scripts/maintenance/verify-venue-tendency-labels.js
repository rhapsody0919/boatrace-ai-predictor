#!/usr/bin/env node
/**
 * 会場×枠番の傾向の表の行名は、幅（スマホ・PC）で変えない固定の名で、札の範囲と合うこと（「発走率」「展示転換」の意味のずれ、
 * 決まり手の%が「1着になった走のうち」と読めない不具合の再発を止める。ファン評価 P1 2026-12-21、AGENTS「札の呼び名と実際の範囲を合わせる」）。ja・en の訳だけを見る（DB・ネット不要）。
 */
import ja from "../../src/locales/ja/common.json" with { type: "json" };
import en from "../../src/locales/en/common.json" with { type: "json" };

let failed = 0;
const check = (name, ok) => {
  console.log(`${ok ? "✅" : "❌"} ${name}`);
  if (!ok) failed += 1;
};

const ROWS = [
  ["rowTechnique", "rowTechniqueShort"],
  ["rowTopStart", "rowTopStartShort"],
  ["rowLosing", "rowLosingShort"],
  ["rowExhibitionTop", "rowExhibitionTopShort"],
];
for (const [lang, v] of [["ja", ja.venueTendency], ["en", en.venueTendency]]) {
  for (const [full, short] of ROWS) {
    check(`${lang}: ${full} は幅で名を変えない（短い名と同じ）`, v[full] === v[short]);
  }
}
const jaNames = ROWS.map(([full]) => ja.venueTendency[full]);
check("ja: 行名は 勝ち方・トップST率・負け方・展示1位→1着", jaNames.join("|") === "勝ち方|トップST率|負け方|展示1位→1着");
check("ja: 「発走率」「展示転換」を使わない（発走は出走の意味、展示転換はファンの言葉でない）", !jaNames.some((n) => /発走|展示転換/.test(n)));
check("ja: 注記が決まり手の%の母数（その枠が1着になった走）と展示1位（展示タイム）を断る", /1着になった走/.test(ja.venueTendency.note) && /展示タイム/.test(ja.venueTendency.note));
check("en: 注記が母数（races that lane won）を断る", /races that lane won/.test(en.venueTendency.note));

if (failed > 0) {
  console.error(`${failed} 件失敗`);
  process.exit(1);
}
