/**
 * モーター2連率の列の名前を出所で分ける（会場ランキングの会場サイトの値は「2連率（会場・%）」、出走表タブは「モーター2連率」）ことを守る
 *
 * 定義の統一（docs/design/definition-unify/inventory.md §1.3、§7 の3。取りまとめの判断 2026-12-01: 凡例は「2連率」のまま、
 * ずれた名前だけ直す案1）。会場ランキングの「2連率（%）」は会場サイトの発表値で、公式の出走表の「公式2連率（%）」と
 * 同じ名前に見えていた。分析の出走表タブの列は「モーター2率」と略していた。DB 接続は不要。
 * 使い方: node scripts/maintenance/verify-motor-rate-names.js
 */
import { renderJsx } from "../lib/renderJsx.js";

// 訳は JSON として import する（fs で src を読まない。guard の決まり）
const locales = {};
for (const lang of ["ja", "en", "zh-TW", "ko"]) {
  locales[lang] = (await import(`../../src/locales/${lang}/common.json`, { with: { type: "json" } })).default;
}
const read = (lang) => locales[lang];
const ja = read("ja");
const lookup = (key) => key.split(".").reduce((o, k) => o?.[k], ja) ?? key;

const failures = [];
const check = (label, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures.push(label);
};

const headOf = async (fromPretest) => {
  const { container, unmount } = await renderJsx(
    new URL("../../src/components/analysis/VenueMotorTable.jsx", import.meta.url),
    {
      t: lookup,
      localize: (p) => p,
      venue: null,
      rows: [],
      maxRate: 0,
      best: null,
      scroll: { scrollRef: null, hasMore: false, updateScroll: () => {}, scrollRight: () => {} },
      sortKey: "top2Rate",
      setSortKey: () => {},
      fromPretest,
      userHeader: lookup("analysis.motorRanking.userHeader"),
    },
    { exportName: "MotorTableWrapper" },
  );
  const heads = [...container.querySelectorAll("thead th")].map((th) => th.textContent.trim());
  await unmount();
  return heads;
};

const venueSite = await headOf(false);
const pretest = await headOf(true);
check(
  `会場ランキング（会場サイトの値）: 率の列は「2連率（会場・%）」と書き、「公式」と書かない（描いた見出し: ${venueSite.join("・")}）`,
  // 375px で値が箱に収まるよう短く（「2連率（会場発表・%）」は en で値が箱の外に出た。ファン評価 1周目 P1）
  // 頭は「2連率」のまま（e2e の並べ替えの試験が /^2連率/ で探す）
  venueSite.some((h) => h.startsWith("2連率（会場")) && !venueSite.some((h) => h.includes("公式")),
);
check(
  `会場ランキング（公式の前検の値）: 率の列は「公式2連率」（描いた見出し: ${pretest.join("・")}）`,
  pretest.some((h) => h.includes("公式2連率")) && !pretest.some((h) => h.includes("会場")),
);
check(
  "分析の出走表タブ: モーターの列は「モーター2連率」（「2率」と略さない）",
  ja.table.motorTop2Rate === "モーター2連率",
);
for (const [lang, word] of [["en", "Venue"], ["zh-TW", "賽艇場"], ["ko", "보트레이스장"]]) {
  const r = read(lang).analysis.motorRanking;
  check(
    `${lang}: 会場ランキングの率の列は会場の発表と書き、公式の列と名前が違う`,
    r.rateHeader.includes(word) && r.rateHeader !== r.officialRateHeader,
  );
}

if (failures.length > 0) {
  console.error(`\n${failures.length} 件の失敗`);
  process.exit(1);
}
console.log("\nすべて成功");
