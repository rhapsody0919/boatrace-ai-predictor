#!/usr/bin/env node
/**
 * モータ情報の一覧の1着率の列: 最大に金枠（motor-stat-rank1）を付けず、見出しに「入れ替え後 4/16〜」を書き、優出数・優勝数の金枠は残す（束18）。
 * 純関数 computeRankClasses と、描いた見出し（MotorListHead）で見る（DB・ネット不要）。オーナーのまとめC の承認（2026-12-02）。
 * 値の下の「N走中」は行のセル（MotorVenueStatCells）を描いて見る。
 */
import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import { renderJsx } from "../lib/renderJsx.js";
import { computeRankClasses } from "../../src/pure/motorChartView.js";
import { bestOf } from "../../src/utils/bestOf.js";
import ja from "../../src/locales/ja/common.json" with { type: "json" };

const ROW_LIST = new URL("../../src/components/analysis/MotorConditionListRow.jsx", import.meta.url);

let failures = 0;
const check = (name, ok, detail = "") => {
  if (ok) console.log(`✅ ${name}`);
  else {
    failures++;
    console.error(`❌ ${name} ${detail}`);
  }
};

{
  const breakdown = [
    { final_count: 1, championship_count: 0 },
    { final_count: 4, championship_count: 1 },
    { final_count: 2, championship_count: 0 },
  ];
  const c = computeRankClasses(breakdown, { bestOf });
  check("優出数・優勝数の最大には金枠が付く（残す）", c.finalCountRankClass(1) === "motor-stat-rank1" && c.championshipCountRankClass(1) === "motor-stat-rank1" && c.finalCountRankClass(0) === "");
  check("1着率の金枠の関数は返さない（外した）", c.firstPlaceRateRankClass === undefined);
}

await i18next.use(initReactI18next).init({
  lng: "ja",
  resources: { ja: { common: ja } },
  defaultNS: "common",
  ns: ["common"],
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});

// MotorListHead は <thead> を返す（jsdom は div の中でも DOM を作る）
const props = { firstMeet: false, showVenueRank: false, officialMode: false, periodDays: 90, clippedByGeneration: false, generationStart: "2026-04-16", hasPretest: true, showFirstPlaceRate: true, showFinalCount: true, showChampionshipCount: true };
const view = await renderJsx(ROW_LIST, props, { exportName: "MotorListHead" });
const ths = [...view.container.querySelectorAll("th")];
const rate1 = ths.find((th) => th.textContent.startsWith("1着率"));
check("1着率の見出しに「入れ替え後 4/16〜」を2連率の期間と同じ書き方で足す", Boolean(rate1) && /入れ替え後 4\/16〜/.test(rate1.textContent) && Boolean(rate1.querySelector(".motor-head-period")), rate1?.textContent);
await view.unmount();
const view2 = await renderJsx(ROW_LIST, { ...props, generationStart: null }, { exportName: "MotorListHead" });
check("使用開始日が無いときは日付を書かない（1着率だけ）", [...view2.container.querySelectorAll("th")].find((th) => th.textContent.startsWith("1着率"))?.textContent === "1着率");
await view2.unmount();

// 行のセル: 1着率は最大でも金枠なし、値の下に「N走中」（race_count）。優出数の最大は金枠
const noop = () => "";
const cells = (row, i) =>
  renderJsx(ROW_LIST, {
    row,
    i,
    view: {
      showFirstPlaceRate: true, showFinalCount: true, showChampionshipCount: true,
      firstPlaceRates: [16, 18.3], finalCountRankClass: (j) => (j === 1 ? "motor-stat-rank1" : ""), championshipCountRankClass: noop,
      venueStatsFailedCell: "取得失敗", listPowerIndex: () => ({ value: 1.2, n: 20 }), firstMeet: false,
    },
  }, { exportName: "MotorVenueStatCells" });
const cellView = await cells({ race_count: 142, first_place_count: 26, final_count: 4, championship_count: 1 }, 1);
const tds = [...cellView.container.querySelectorAll("td")];
check("1着率: 最大（18.3%）でも金枠を付けず、値の下に「142走中」", tds[0].className === "rate" && tds[0].textContent === "18.3%142走中", `${tds[0].className} / ${tds[0].textContent}`);
check("優出数の最大には金枠を残す", tds[2].classList.contains("motor-stat-rank1"));
await cellView.unmount();

// 訳: 母数は「N走中」で書き、「n/N」の形・日付の直書きを使わない（日付は使用開始日を {{date}} で差し込む）
const motorTexts = JSON.stringify(ja);
check("走数の訳に「{{n}}/{{runs}}」の形（n/N。日付に読める）が無い", !/\{\{(n|runs|raceCount)\}\}\s*\/\s*\{\{(n|runs|raceCount)\}\}/.test(motorTexts));
check("1着率の見出しの日付を訳に直書きしない（4/16 などが訳のどこにも無い）", !motorTexts.includes("入れ替え後 4/16"));
check("1着率の母数の訳は「{{n}}走中」", ja.analysis.motor.firstPlaceRunsOf === "{{n}}走中");

if (failures > 0) {
  console.error(`verify-motor-first-rate-column: ${failures} 件 NG`);
  process.exit(1);
}
console.log("verify-motor-first-rate-column: OK");
