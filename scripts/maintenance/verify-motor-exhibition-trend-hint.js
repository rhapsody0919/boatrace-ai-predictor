#!/usr/bin/env node
/**
 * モーターの展示タイムの推移の読み方（その日の最初の展示・上ほど速い・整備で変わる・率の図と始まりがずれる理由）を図の下の注でなく見出しの横の「?」に出すことを守る（plan.md §14、部品 R-141・T-13）。
 *
 * MotorConditionDrillSections の ExhibitionTrendSection を ja の訳で描き、
 * 図の下に注（table-note の exhibitionTrendNote）が無いこと、見出しと「?」（termHints.motorExhibitionTrend）が1つの包み（.usage-history-head）に並ぶこと、
 * 率の推移（RateTrendSection）の図の下に始まりの注（trendStartNote）が無いこと、
 * 「?」を押すと各点の出どころ（その日の最初のレース）・上ほど速い向き・率の図より始まりが早いことが出ること、
 * 率の推移の「?」（termHints.motorRate1Source）にも始まりが遅い理由が出ることを ja の描画で確かめる（4言語の揃いは verify-i18n-consistency）。
 */
import { drawPart, tJa } from "./verifyData/motor-tab-readability-render.js";

// 製品の部品（この verify の場所からの相対パス）。drawPart は src/ からの相対で受ける
const SECTIONS_SRC = "../../src/components/analysis/MotorConditionDrillSections.jsx";
const sections = SECTIONS_SRC.replace("../../src/", "");

const say = console.log.bind(console);

// 見出しの横の「?」を押し、開いた吹き出しの文を返す（吹き出しは body の末尾に出る）
async function openHint(c, view) {
  const button = c.querySelector(".usage-history-head .term-hint__button");
  if (!button) return "";
  await view.act(async () => button.click());
  return c.ownerDocument.querySelector(".term-hint__popover")?.textContent ?? "";
}
const failures = [];
const check = (label, ok) => {
  say(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures.push(label);
};

const props = {
  exhibitionChartData: [
    { date: "10-01", exhibition_time: 6.8 },
    { date: "10-05", exhibition_time: 6.9 },
    { date: "10-09", exhibition_time: 6.75 },
  ],
  exhibitionAxis: { domain: [6.6, 7], ticks: [6.6, 6.8, 7] },
  emptyKey: (k) => k,
};

const seen = await drawPart(
  sections,
  props,
  (c) => {
    const heading = c.querySelector("h3.selected-motor-heading");
    return {
      heading: heading?.textContent ?? null,
      notes: [...c.querySelectorAll(".table-note")].map((el) => el.textContent),
      hintBesideHeading: Boolean(
        heading?.parentElement?.matches(".usage-history-head") && heading.parentElement.querySelector(":scope > .term-hint"),
      ),
    };
  },
  "ExhibitionTrendSection",
);
const exhibitionHint = await drawPart(sections, props, openHint, "ExhibitionTrendSection");

check("見出しは展示タイムの推移", seen.heading === tJa("analysis.motor.exhibitionTrendHeading"));
check("図の下に展示タイムの注を出さない", seen.notes.length === 0);
check("見出しの横に「?」がある（見出しと1つの包みに並ぶ）", seen.hintBesideHeading);

// 率の推移: 先頭の 0 を落とした（累計が付く前の日がある）ときも、図の下に始まりの注を出さない
const rateNotes = await drawPart(
  sections,
  {
    chartData: [
      { date: "10-05", motor_2rate: 30, motor_3rate: 50 },
      { date: "10-09", motor_2rate: 35, motor_3rate: 55 },
    ],
    trendData: { trend: [] },
    drillTallyState: "done",
    firstRatedIndex: 1,
    emptyKey: (k) => k,
  },
  (c) => [...c.querySelectorAll(".table-note")].map((el) => el.textContent),
  "RateTrendSection",
);
check("率の推移の図の下に、始まりがずれる理由の注を出さない", !rateNotes.includes(tJa("analysis.motor.trendStartNote")));

// 率の推移（1着率がある＝見出しの横に「?」がある）の「?」
const rateHint = await drawPart(
  sections,
  {
    chartData: [
      { date: "10-05", motor_2rate: 30, motor_3rate: 50, motor_1rate: 15, motor_1runs: 20 },
      { date: "10-09", motor_2rate: 35, motor_3rate: 55, motor_1rate: 16, motor_1runs: 30 },
    ],
    trendData: { trend: [] },
    drillTallyState: "done",
    emptyKey: (k) => k,
  },
  openHint,
  "RateTrendSection",
);
check(
  "展示タイムの「?」を押すと、各点の出どころ（その日の最初のレース）・上ほど速い向き・率の図と始まりがずれる理由が出る",
  [/最初のレース/, /上ほど速く/, /始まりが遅い/].every((re) => re.test(exhibitionHint)),
);
// 始まりのずれに気づくのは率の図を見ているときなので、率の推移の「?」にも同じ理由を書く（ファン評価 12/7 の P2）
check("率の推移の「?」を押すと、展示タイムの図より始まりが遅い理由も出る", /始まりが遅い/.test(rateHint));

if (failures.length > 0) {
  console.error(`\n${failures.length} 件 NG`);
  process.exit(1);
}
say("\nすべて OK");
