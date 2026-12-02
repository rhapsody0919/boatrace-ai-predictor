#!/usr/bin/env node
/**
 * 基本情報タブの「今の値」の平均ST の題は、選んだ期（公式／今期／直近3ヶ月／直近1ヶ月）を名前に出すことを守る
 *
 * 定義の統一（docs/design/definition-unify/inventory.md §4.2 の C1・§4.3 の1・§7 の5）。期が「公式」なら公式の期別成績、
 * ほかは当サイトの集計（F・L・欠場を外した走の平均）と、同じ「平均STの今の値」の題で中身が入れ替わっていた。
 * 名前だけを直し、値は変えない。推移の題（期を選ばない）は今のまま。ほかの3指標は、期が当サイトの集計のときだけ題に期を出し、
 * 勝率は札と同じ「1着率」と呼ぶ（E-5b、ファン評価 #4041 の P2）。期が公式のときは今のまま。
 * 部品（ViewHead）を本物の i18next（試験の訳）で描いて題の組み立てを見る。使い手が選んだ期を渡すことは
 * e2e/basic-info-avgst-period-name.spec.js が画面で見る。DB 接続は不要。
 * 使い方: node scripts/maintenance/verify-basic-info-avgst-period-name.js
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { renderJsx } from "../lib/renderJsx.js";

// 試験の訳（部品の組み立てだけを見る。ja の実の字は e2e/basic-info-avgst-period-name.spec.js が画面で見る。
// 4言語にキーがそろうことは verify-i18n-consistency.js が見る）
const ja = {
  wakuInfo: { metrics: { winRate: "1着率" } },
  basicInfo: {
    metrics: { winRate: "勝率", top2Rate: "2連対率", avgSt: "平均ST" },
    periods: { official: "公式", term: "今期", last3m: "直近3ヶ月", last1m: "直近1ヶ月" },
    trend: {
      view: { now: "今の値", trend: "推移" },
      viewLabel: "見せ方",
      title: "{{metric}}の推移（直近30走ごと）",
      winRateTitle: "{{metric}}の推移",
      nowTitle: "{{metric}}の今の値",
      avgStNamed: "平均ST（{{period}}）",
      metricNamed: "{{metric}}（{{period}}）",
    },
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

const TREND = new URL("../../src/components/race/basic-info/BasicInfoTrend.jsx", import.meta.url);
// renderJsx で JSX を読めるようにしてから、名前つきの export（ViewHead）を描く
const first = await renderJsx(TREND, {}, { exportName: "ViewHead" }).catch(() => null);
await first?.unmount?.();
const { ViewHead } = await import(TREND.href);
const title = (props) => {
  const html = renderToStaticMarkup(createElement(ViewHead, { setView: () => {}, ...props }));
  return html.match(/<p class="trc-title">([^<]*)<\/p>/)?.[1] ?? "";
};

check("公式: 「平均ST（公式）の今の値」", title({ view: "now", metric: "avgSt", period: "official" }) === "平均ST（公式）の今の値");
check("今期: 「平均ST（今期）の今の値」", title({ view: "now", metric: "avgSt", period: "term" }) === "平均ST（今期）の今の値");
check("直近3ヶ月: 「平均ST（直近3ヶ月）の今の値」", title({ view: "now", metric: "avgSt", period: "last3m" }) === "平均ST（直近3ヶ月）の今の値");
check("直近1ヶ月: 「平均ST（直近1ヶ月）の今の値」", title({ view: "now", metric: "avgSt", period: "last1m" }) === "平均ST（直近1ヶ月）の今の値");
check("推移の題は期を出さない", title({ view: "trend", metric: "avgSt", period: "term" }) === "平均STの推移（直近30走ごと）");
// ほかの指標（E-5b）: 期が公式なら今のまま、当サイトの集計なら期を出し、勝率は札と同じ「1着率」
check("ほかの指標・公式: 今のまま「2連対率の今の値」", title({ view: "now", metric: "top2Rate", period: "official" }) === "2連対率の今の値");
check("ほかの指標・今期: 「2連対率（今期）の今の値」", title({ view: "now", metric: "top2Rate", period: "term" }) === "2連対率（今期）の今の値");
check("勝率・公式: 今のまま「勝率の今の値」", title({ view: "now", metric: "winRate", period: "official" }) === "勝率の今の値");
check("勝率・直近1ヶ月: 札と同じ「1着率（直近1ヶ月）の今の値」", title({ view: "now", metric: "winRate", period: "last1m" }) === "1着率（直近1ヶ月）の今の値");
check("勝率の推移の題は期を出さない", title({ view: "trend", metric: "winRate", period: "term" }) === "勝率の推移");
check("期を渡されなければ今のまま「平均STの今の値」", title({ view: "now", metric: "avgSt" }) === "平均STの今の値");

if (failures.length) {
  console.error(`\n失敗 ${failures.length}件`);
  process.exit(1);
}
console.log("\n全ての検証に成功しました");
