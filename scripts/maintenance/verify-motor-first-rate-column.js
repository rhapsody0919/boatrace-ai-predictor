#!/usr/bin/env node
/**
 * モータ情報の一覧の1着率の列: 最大に金枠（motor-stat-rank1）を付けず、見出しの下に値の出どころ「会場公式の集計」を書き（「入れ替え後」と日付は書かない。値は会場公式サイトの集計で、期間が使用開始日と一致すると確かめられない）、優出数・優勝数の最大にも金枠を付けない（M 規則2、オーナー 2026-12-09。前は束18で残していた）。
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
  check("優出数・優勝数の最大にも金枠を付けない（M 規則2、H5 オーナー承認 12/9）", [0, 1, 2].every((i) => c.finalCountRankClass(i) === "" && c.championshipCountRankClass(i) === "") && c.hasHighlightedCell === false);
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
check(
  "1着率の見出しの下は値の出どころ「会場公式の集計」。使用開始日があっても「入れ替え後」と日付は書かない（値は会場公式サイトの集計で、期間が使用開始日と一致すると確かめられない）",
  Boolean(rate1) && rate1.querySelector(".motor-head-period")?.textContent.replace("\u200b", "") === "会場公式の集計" && !/入れ替え後|\d+\/\d+/.test(rate1.textContent),
  rate1?.textContent,
);
await view.unmount();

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
check("1着率の見出しの訳に日付・「入れ替え後」を直書きしない", ja.analysis.motor.firstPlaceRateSource.replace("\u200b", "") === "会場公式の集計" && !motorTexts.includes("入れ替え後 4/16"));
check("1着率の母数の訳は「{{n}}走中」", ja.analysis.motor.firstPlaceRunsOf === "{{n}}走中");

if (failures > 0) {
  console.error(`verify-motor-first-rate-column: ${failures} 件 NG`);
  process.exit(1);
}
console.log("verify-motor-first-rate-column: OK");
