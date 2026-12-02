#!/usr/bin/env node
/**
 * 基本情報タブで「推移」に切り替えて勝率を見るとき、指標の札と注意の文を自社集計の「1着率」にしないことを守る
 *
 * 勝率の推移は公式の期別成績の図（WinRateTrend、題は「勝率の推移」）なのに、期かグレードが当サイトの集計のままだと、
 * 札は「1着率」・注意の文は自社集計の説明のままだった（#4104 のファン評価 P2）。推移（勝率）のときは公式の「勝率」と呼ぶ。
 * 今の値のときと、勝率以外の指標は今のまま。部品（FilterControls）を本物の i18next で描いて見る。DB 接続は不要。
 * 使い方: node scripts/maintenance/verify-basic-info-trend-winrate-label.js
 */
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { renderJsx } from "../lib/renderJsx.js";

const CAVEAT = "CAVEAT-OWN-WINRATE";
const resources = {
  wakuInfo: { metrics: { winRate: "1着率" } },
  basicInfo: {
    metrics: { winRate: "勝率", top2Rate: "2連対率", top3Rate: "3連対率", avgSt: "平均ST" },
    winRateSwitchCaveat: CAVEAT,
  },
};
await i18n.use(initReactI18next).init({ lng: "ja", ns: ["common"], defaultNS: "common", resources: { ja: { common: resources } } });

const url = new URL("../../src/components/race/basic-info/FilterControls.jsx", import.meta.url);
await (await renderJsx(url, {}).catch(() => null))?.unmount?.();
const { default: FilterControls } = await import(url.href);
const baseProps = {
  metric: "winRate",
  setMetric: () => {},
  scope: "national",
  setScope: () => {},
  grade: "all",
  setGrade: () => {},
  period: "last1m",
  setPeriod: () => {},
  needsOwnAggregation: true,
};
const render = (over) => renderToStaticMarkup(createElement(FilterControls, { ...baseProps, ...over }));

const cases = [
  ["今の値・当サイトの集計: 札は「1着率」と注意の文", {}, (h) => h.includes(">1着率<") && h.includes(CAVEAT)],
  ["推移・勝率: 札は公式の「勝率」で「1着率」を出さない", { hideScope: true, hidePeriod: true }, (h) => h.includes(">勝率<") && !h.includes(">1着率<")],
  ["推移・勝率: 自社集計の注意の文を出さない", { hideScope: true, hidePeriod: true }, (h) => !h.includes(CAVEAT)],
  ["推移・2連対率: 今まで通り札は「2連対率」", { metric: "top2Rate", hidePeriod: true }, (h) => h.includes(">2連対率<")],
];
const failed = cases.filter(([, over, ok]) => !ok(render(over)));
for (const [label] of cases) console.log(`${failed.some(([l]) => l === label) ? "FAIL" : "OK  "} ${label}`);
assert.equal(failed.length, 0, `失敗 ${failed.length}件`);
console.log("\n全ての検証に成功しました");
