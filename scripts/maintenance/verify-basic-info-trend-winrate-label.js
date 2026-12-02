#!/usr/bin/env node
/**
 * 基本情報タブで「推移」に切り替えて勝率を見るとき、指標の札と注意の文を自社集計の「1着率」にしないことを守る
 *
 * 勝率の推移は公式の期別成績の図（WinRateTrend、題は「勝率の推移」）なのに、期かグレードが当サイトの集計のままだと、
 * 札は「1着率」・注意の文は自社集計の説明のままだった（#4104 のファン評価 P2）。推移（勝率）のときは公式の「勝率」と呼ぶ。
 * 今の値のときと、勝率以外の指標は今のまま。部品（FilterControls）を本物の i18next（試験の訳）で描いて見る。DB 接続は不要。
 * 使い方: node scripts/maintenance/verify-basic-info-trend-winrate-label.js
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { renderJsx } from "../lib/renderJsx.js";

const ja = {
  wakuInfo: { metrics: { winRate: "1着率" } },
  basicInfo: {
    metrics: { winRate: "勝率", top2Rate: "2連対率", top3Rate: "3連対率", avgSt: "平均ST" },
    winRateSwitchCaveat: "CAVEAT-OWN-WINRATE",
  },
};
await i18n.use(initReactI18next).init({
  lng: "ja",
  defaultNS: "common",
  ns: ["common"],
  resources: { ja: { common: ja } },
  interpolation: { escapeValue: false },
});

const failures = [];
const check = (label, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures.push(label);
};

const FILTER = new URL("../../src/components/race/basic-info/FilterControls.jsx", import.meta.url);
const first = await renderJsx(FILTER, {}).catch(() => null);
await first?.unmount?.();
const FilterControls = (await import(FILTER.href)).default;
const html = (props) =>
  renderToStaticMarkup(
    createElement(FilterControls, {
      metric: "winRate",
      setMetric: () => {},
      scope: "national",
      setScope: () => {},
      grade: "all",
      setGrade: () => {},
      period: "last1m",
      setPeriod: () => {},
      needsOwnAggregation: true,
      ...props,
    }),
  );

const now = html({});
check("今の値・当サイトの集計: 札は「1着率」、注意の文が出る", now.includes(">1着率<") && now.includes("CAVEAT-OWN-WINRATE"));
const trendWin = html({ hideScope: true, hidePeriod: true });
check("推移・勝率: 札は公式の「勝率」で「1着率」を出さない", trendWin.includes(">勝率<") && !trendWin.includes(">1着率<"));
check("推移・勝率: 自社集計の注意の文を出さない", !trendWin.includes("CAVEAT-OWN-WINRATE"));
const trendTop2 = html({ metric: "top2Rate", hidePeriod: true });
check("推移・2連対率: 今まで通り（札は「2連対率」）", trendTop2.includes(">2連対率<"));

if (failures.length) {
  console.error(`\n失敗 ${failures.length}件`);
  process.exit(1);
}
console.log("\n全ての検証に成功しました");
