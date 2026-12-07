#!/usr/bin/env node
/**
 * モーターの展示タイムの推移の読み方（その日の最初の展示・上ほど速い・整備で変わる）を図の下の注でなく見出しの「?」に出すことを守る（plan.md §14、部品 R-141・T-13）。
 *
 * MotorConditionDrillSections の ExhibitionTrendSection を ja の訳で描き、
 * 図の下に注（table-note の exhibitionTrendNote）が無いこと、見出しの横に「?」（termHints.motorExhibitionTrend）があること、
 * 「?」の説明が4言語とも各点の出どころ（その日の最初のレース）と上ほど速い向きを書くことを確かめる。
 */
import { readFileSync } from "node:fs";
import { drawPart, tJa } from "./verifyData/motor-tab-readability-render.js";

const say = console.log.bind(console);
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
  "components/analysis/MotorConditionDrillSections.jsx",
  props,
  (c) => {
    const heading = c.querySelector("h3.selected-motor-heading");
    return {
      heading: heading?.textContent ?? null,
      notes: [...c.querySelectorAll(".table-note")].map((el) => el.textContent),
      hintNextToHeading: Boolean(heading?.parentElement?.querySelector(".term-hint")),
    };
  },
  "ExhibitionTrendSection",
);

check("見出しは展示タイムの推移", seen.heading === tJa("analysis.motor.exhibitionTrendHeading"));
check("図の下に展示タイムの注を出さない", seen.notes.length === 0);
check("見出しの横に「?」がある", seen.hintNextToHeading);

const pattern = {
  ja: [/最初のレース/, /上ほど速く/],
  en: [/first race/, /higher is faster/],
  ko: [/첫 레이스/, /위로 갈수록 빠르게/],
  "zh-TW": [/第一場/, /越上方越快/],
};
for (const [lang, res] of Object.entries(pattern)) {
  const dict = JSON.parse(readFileSync(new URL(`../../src/locales/${lang}/common.json`, import.meta.url), "utf8"));
  const hint = dict.termHints?.motorExhibitionTrend ?? "";
  check(`${lang}: 「?」の説明が各点の出どころと上下の向きを書く`, res.every((re) => re.test(hint)));
}

if (failures.length > 0) {
  console.error(`\n${failures.length} 件 NG`);
  process.exit(1);
}
say("\nすべて OK");
