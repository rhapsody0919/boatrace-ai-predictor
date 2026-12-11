#!/usr/bin/env node
/**
 * モーターのドリルダウンの鮮度と会場内順位の「?」: 名前の外に「?」を1つ置き、開くと意味の段、頭に「集計期間: …」（会場公式サイトの値。締め日が分かれば範囲、無ければ取得の日まで、日付は 2025/12/17 の形）、鮮度は読み方「節の終わりにしか変わりません」を出す。取得の日が無ければ期間の行を出さない（M2、plan.md §14、オーナー承認 2026-12-11）。
 * 製品の部品（FreshnessBadgeRow・VenueRankBadgeRow）を描いて「?」を押し、吹き出しの字を ja・en で完全一致で見る（DB・ネット不要）。
 */
import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import { renderJsx } from "../lib/renderJsx.js";
import ja from "../../src/locales/ja/common.json" with { type: "json" };
import en from "../../src/locales/en/common.json" with { type: "json" };

const DRILL = new URL("../../src/components/analysis/MotorConditionDrill.jsx", import.meta.url);

let failures = 0;
const check = (name, ok, detail = "") => {
  if (ok) console.log(`✅ ${name}`);
  else {
    failures++;
    console.error(`❌ ${name} ${detail}`);
  }
};

await i18next.use(initReactI18next).init({
  lng: "ja",
  resources: { ja: { common: ja }, en: { common: en } },
  defaultNS: "common",
  ns: ["common"],
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});

// 部品を描き、名前の字・「?」の数・吹き出しの字を返す
const draw = async (exportName, props, lng = "ja") => {
  await i18next.changeLanguage(lng);
  const view = await renderJsx(DRILL, props, { exportName });
  const label = view.container.querySelector(".motor-stat-badge-row-label")?.textContent ?? null;
  const hints = [...view.container.querySelectorAll(".term-hint__button")];
  let popover = null;
  if (hints[0]) {
    await view.act(() => hints[0].click());
    popover = view.document.querySelector(".term-hint__popover")?.textContent ?? null;
  }
  await view.unmount();
  await i18next.changeLanguage("ja");
  return { label, hints: hints.length, popover };
};

const stats = { raceCount: 39, meetCount: 6, fetchFailed: false, scrapedDate: "2026-09-29", statsPeriodStart: "2025-12-17", statsPeriodEnd: "2026-09-25" };
const MEAN_FRESH = "モーターの鮮度とは入れ替えから今までに、このモーターが走った回数と出た節の数";
const MEAN_RANK = "会場内順位とは会場の全モーターを、会場公式サイトの2連率で並べた順位";

{
  const r = await draw("FreshnessBadgeRow", { venueMotorStats: stats });
  check("鮮度: 名前の字は変えず（「?」は名前の外）、「?」は1つ", r.label === `🔧 ${ja.analysis.motor.freshnessLabel}` && r.hints === 1, JSON.stringify(r));
  check("鮮度: 意味 → 集計期間（締め日の範囲と取得の日）→ 読み方（完全一致）",
    r.popover === `${MEAN_FRESH}集計期間: 2025/12/17〜2026/09/25（会場公式サイトの値。2026/09/29 取得）節の終わりにしか変わりません。`, String(r.popover));
}
{
  const r = await draw("FreshnessBadgeRow", { venueMotorStats: { ...stats, statsPeriodStart: null, statsPeriodEnd: null } });
  check("鮮度: 締め日が分からないと「入れ替えから 取得の日 まで」", r.popover?.includes("集計期間: 入れ替えから 2026/09/29 取得まで（会場公式サイトの値）"), String(r.popover));
}
{
  const r = await draw("FreshnessBadgeRow", { venueMotorStats: { ...stats, scrapedDate: null } });
  check("鮮度: 取得の日が無ければ集計期間の行を出さない", r.popover !== null && !r.popover.includes("集計期間"), String(r.popover));
}
{
  const ranking = { rank: 3, total: 60, tied: 1, value: 41.2, scrapedDate: "2026-09-29" };
  const r = await draw("VenueRankBadgeRow", { venueMotorRanking: ranking });
  check("順位: 名前の字は変えず、「?」は1つ", r.label === `🏆 ${ja.analysis.motor.venueRankLabel}` && r.hints === 1, JSON.stringify(r));
  check("順位: 意味 → 集計期間（取得の日まで）だけ（完全一致）", r.popover === `${MEAN_RANK}集計期間: 入れ替えから 2026/09/29 取得まで（会場公式サイトの値）`, String(r.popover));
  const e = await draw("VenueRankBadgeRow", { venueMotorRanking: ranking }, "en");
  check("順位（en）: 意味と期間を訳で出す", e.popover === `${en.termMeanings.motorVenueRank.title}${en.termMeanings.motorVenueRank.text}${en.termHintPeriodLabel}: From the replacement to 2026/09/29, when fetched (venue site's values)`, String(e.popover));
}
{
  const r = await draw("VenueRankBadgeRow", { venueMotorRanking: null });
  check("順位が無ければ行ごと出さない（「?」も無い）", r.label === null && r.hints === 0, JSON.stringify(r));
}

if (failures > 0) {
  console.error(`verify-motor-drill-official-hints: ${failures} 件 NG`);
  process.exit(1);
}
console.log("verify-motor-drill-official-hints: OK");
