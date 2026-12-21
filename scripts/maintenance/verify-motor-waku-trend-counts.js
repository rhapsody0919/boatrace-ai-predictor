#!/usr/bin/env node
/**
 * モーターのコース別の展示平均の母数と、率の推移の「?」の集計期間: 展示平均の下の「N走中」は展示のあった走の数で、1着率の走数と違うときだけ出す。率の推移の「?」は1着率の線の有無によらず図の点があれば出し、頭は図の点の始まりと終わりの日（2025/12/17〜2026/09/28 の形）（M2、plan.md §14、オーナー承認 2026-12-11）。
 * 製品の部品（MotorWakuStatsGrid・RateTrendSection）を ja の訳で描き、展示の母数の字と、「?」を押した吹き出しの頭を見る（DB・ネット不要）。
 */
import { drawPart, tJa } from "./verifyData/motor-tab-readability-render.js";

// 見る部品（製品のファイル）。drawPart は src/ からの相対か URL を受ける
const WAKU = new URL("../../src/components/analysis/MotorWakuStatsGrid.jsx", import.meta.url).href;
const SECTIONS = new URL("../../src/components/analysis/MotorConditionDrillSections.jsx", import.meta.url).href;

const failures = [];
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}${ok ? "" : ` ${detail}`}`);
  if (!ok) failures.push(label);
};

// ---- コース別: 展示平均の母数 ----
const row = (course, raceCount, times) => ({
  course,
  raceCount,
  winRate: 50,
  top2Rate: 60,
  top3Rate: 70,
  avgExhibitionTime: times.length ? times.reduce((a, b) => a + b, 0) / times.length : null,
  exhibitionTrend: times.map((time, i) => ({ date: `2026-10-0${i + 1}`, time })),
});
const waku = await drawPart(
  WAKU,
  {
    // 1コース: 40走のうち展示は3走（母数が違う）。2コース: 2走で展示も2走（同じ）。3コース: 展示なし
    rows: [row(1, 40, [6.7, 6.9, 6.8]), row(2, 2, [6.8, 6.9]), row(3, 5, [])],
    generationStart: "2026-01-01",
    fetchFailed: false,
    embedded: false,
    highlightCourse: null,
    onSelectCourse() {},
  },
  (c) =>
    [...c.querySelectorAll(".motor-waku-table tbody tr")].map((tr) => ({
      exhibitionN: tr.querySelector(".motor-waku-exhibition-n")?.textContent ?? null,
      exhibitionSmall: tr.querySelector(".motor-waku-exhibition-n")?.classList.contains("is-small-sample") ?? null,
      cell: tr.querySelector(".motor-waku-exhibition-cell")?.textContent ?? null,
    })),
);
check("展示の走数が1着率の走数と違えば、展示平均の下に展示の走数を出す（40走中、展示3走）", waku[0]?.exhibitionN === "3走中", JSON.stringify(waku[0]));
check("展示の走数が6走未満なら、ほかの少ない走数と同じ橙（is-small-sample）にする", waku[0]?.exhibitionSmall === true, JSON.stringify(waku[0]));
check("展示の走数が1着率の走数と同じなら繰り返さない", waku[1]?.exhibitionN === null, JSON.stringify(waku[1]));
check("展示が無いコースには母数を出さない", waku[2]?.exhibitionN === null, JSON.stringify(waku[2]));

// ---- 率の推移の「?」の集計期間 ----
async function openHint(c, view) {
  const button = c.querySelector(".usage-history-head .term-hint__button");
  if (!button) return "";
  await view.act(async () => button.click());
  return c.ownerDocument.querySelector(".term-hint__popover")?.textContent ?? "";
}
const trend = [
  { date: "2025-12-17", motor_2rate: 0, motor_3rate: 0 },
  { date: "2025-12-28", motor_2rate: 30, motor_3rate: 50 },
  { date: "2026-09-28", motor_2rate: 40, motor_3rate: 57 },
];
const chartRow = (date, r2) => ({ date, motor_2rate: r2, motor_3rate: r2 + 10, motor_1rate: 15, motor_1runs: 20 });
const base = { drillTallyState: "done", emptyKey: (k) => k };
const label = `${tJa("termHintPeriodLabel")}: `;
// 図が全部の点（入れ替えの日の 0 から）を描くとき
const all = await drawPart(SECTIONS, { ...base, trendData: { trend }, chartData: [chartRow("12-17", 0), chartRow("12-28", 30), chartRow("09-28", 40)] }, openHint, "RateTrendSection");
check("集計期間は図の始まりの日（入れ替えの日の点）から最後の点まで、年つきの斜線の日", all.startsWith(`${label}2025/12/17〜2026/09/28`), all.slice(0, 80));
// 先頭の 0 を落とした図（累計が付いた日から）のとき
const rated = await drawPart(SECTIONS, { ...base, trendData: { trend }, chartData: [chartRow("12-28", 30), chartRow("09-28", 40)] }, openHint, "RateTrendSection");
check("先頭の点を落とした図では、集計期間も図の始まり（累計が付いた日）から", rated.startsWith(`${label}2025/12/28〜2026/09/28`), rated.slice(0, 80));
// 年つきの推移が無いときは集計期間の行を出さない（説明は出す）
const noTrend = await drawPart(SECTIONS, { ...base, trendData: { trend: [] }, chartData: [chartRow("12-28", 30)] }, openHint, "RateTrendSection");
check("年つきの推移が無いときは集計期間の行を出さず、説明だけ", !noTrend.includes(label) && noTrend.includes(tJa("termHints.motorRate1Source")), noTrend.slice(0, 80));
// 1着率の線が無い図でも「?」を出し、頭に集計期間、説明は1着率に触れない文（オーナー承認 2026-12-11）
const no1Row = (date, r2) => ({ date, motor_2rate: r2, motor_3rate: r2 + 10 });
const no1 = await drawPart(SECTIONS, { ...base, trendData: { trend }, chartData: [no1Row("12-28", 30), no1Row("09-28", 40)] }, openHint, "RateTrendSection");
check("1着率の無い図でも「?」を出し、集計期間の後に1着率に触れない説明（完全一致）",
  no1 === `${label}2025/12/28〜2026/09/28${tJa("termHints.motorRateTrend")}` && !/1着率/.test(no1), no1.slice(0, 120));
const empty = await drawPart(SECTIONS, { ...base, trendData: { trend }, chartData: [] }, (c) => c.querySelectorAll(".term-hint__button").length, "RateTrendSection");
check("図の点が無いときは「?」を出さない（見出しだけ）", empty === 0, String(empty));
check("「?」の説明は短く（分母と使用履歴の走数の断りを外す）、各点の値と始まりが遅い理由は残す",
  !/分母|使用履歴/.test(tJa("termHints.motorRate1Source")) && /節の初日/.test(tJa("termHints.motorRate1Source")) && /始まりが遅い/.test(tJa("termHints.motorRate1Source")));

if (failures.length > 0) {
  console.error(`\nverify-motor-waku-trend-counts: ${failures.length} 件 NG`);
  process.exit(1);
}
console.log("\nverify-motor-waku-trend-counts: OK");
