#!/usr/bin/env node
/**
 * 会場ページの2つの表（進入コース別の1着率・決まり手）の「全国」の列に「?」を置き、全国がこの会場を含むこと（と1コースの色は会場を除く全国と比べること）を書くことを守る
 *
 * 定義の統一（docs/design/definition-unify/inventory.md §3.2 の2・§3.3・§7 の4 の後半）。全国の列の値はこの会場を含む全24会場の合計
 * （src/data/venueSummaryStats.js の national.races は24会場の races の和）だが、1コースの緑・赤は会場を除く全国との z で決まる
 * （docs/reference/venue-summary-stats.md「全国との比較」）。画面に説明が無かった。名前と値は変えない。
 * 2つの表を本物の i18next（ja の訳）と静的な会場の値で描き、各表の「全国」の見出しの「?」を押して吹き出しの字を見る。DB 接続は不要。
 * 使い方: node scripts/maintenance/verify-venue-national-hint.js
 */
import { readFileSync } from "node:fs";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { renderJsx } from "../lib/renderJsx.js";

const ja = JSON.parse(readFileSync(new URL("../../src/locales/ja/common.json", import.meta.url), "utf8"));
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

// 2つの表を本物の値（静的な会場の集計）で描く。カードは記事の読み込み（import.meta.glob）を持つので表だけを描く
const { VENUE_SUMMARY_STATS } = await import(new URL("../../src/data/venueSummaryStats.js", import.meta.url).href);
const { venueCourseTableRows } = await import(new URL("../../src/pure/venueCourseTableRows.js", import.meta.url).href);
const venue = VENUE_SUMMARY_STATS.venues["1"];
const national = VENUE_SUMMARY_STATS.national;
const t = i18n.t.bind(i18n);
const courseTable = await renderJsx(new URL("../../src/components/venue/VenueCourseTable.jsx", import.meta.url), {
  t,
  rows: venueCourseTableRows(venue, national),
});
const techniqueTable = await renderJsx(new URL("../../src/components/venue/VenueTechniqueTable.jsx", import.meta.url), {
  t,
  venue,
  national,
});
const { document } = courseTable;
const tables = [courseTable, techniqueTable];

// 表の「全国」の見出しの「?」を押し、出た吹き出しの字を返す（もう一度押して閉じる）
const hintOf = async (tableTestId) => {
  const headers = [...document.querySelectorAll(`[data-testid="${tableTestId}"] thead th`)];
  const nationalHead = headers.find((th) => th.textContent.startsWith(ja.venueCharacteristics.techniqueNational));
  const button = nationalHead?.querySelector(".term-hint__button");
  if (!button) return null;
  const owner = tables.find((r) => r.container.contains(button));
  await owner.act(() => button.dispatchEvent(new window.MouseEvent("click", { bubbles: true })));
  const text = document.querySelector(".term-hint__popover")?.textContent ?? "";
  await owner.act(() => button.dispatchEvent(new window.MouseEvent("click", { bubbles: true })));
  return text;
};

const course = await hintOf("venue-course-table");
check("進入コースの表: 「全国」の見出しに「?」がある", course !== null);
check("進入コースの表: 全国はこの会場を含む全24会場", Boolean(course?.includes("この会場を含む全24会場")));
check("進入コースの表: 1コースの緑・赤はこの会場を除いた全国と比べる", Boolean(course?.includes("この会場を除いた全国と比べて")));

const technique = await hintOf("venue-technique-table");
check("決まり手の表: 「全国」の見出しに「?」がある", technique !== null);
check("決まり手の表: 全国はこの会場を含む全24会場", Boolean(technique?.includes("この会場を含む全24会場")));
check("決まり手の表: 色の判定は無いので、除いた全国のことは書かない", technique !== null && !technique.includes("除いた"));

// 見出しの字は今のまま（「全国」だけ。「?」は兄弟の要素）
const headerText = (id) =>
  [...document.querySelectorAll(`[data-testid="${id}"] thead th`)].map((th) => th.childNodes[0]?.textContent ?? "");
check("見出しの字は「全国」のまま", headerText("venue-course-table").includes("全国") && headerText("venue-technique-table").includes("全国"));

await courseTable.unmount();
await techniqueTable.unmount();

if (failures.length) {
  console.error(`\n失敗 ${failures.length}件`);
  process.exit(1);
}
console.log("\n全ての検証に成功しました");
