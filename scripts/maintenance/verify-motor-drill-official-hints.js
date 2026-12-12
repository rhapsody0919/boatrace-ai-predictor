#!/usr/bin/env node
/**
 * モーターのドリルダウンの鮮度と会場内順位の「?」: 名前の外に「?」を1つ置き、開くと意味の段、頭に「集計期間: …」（会場公式サイトの値。締め日が分かれば範囲、無ければ取得の日まで、日付は 2025/12/17 の形）、鮮度は読み方「節の終わりにしか変わりません」を出す。取得の日が無ければ期間の行を出さない（M2、plan.md §14、オーナー承認 2026-12-11）。
 * 製品の部品（FreshnessBadgeRow・VenueRankBadgeRow）を描いて「?」を押し、吹き出しの字を ja で完全一致で見る（DB・ネット不要）。
 */
import { drawPart, tJa } from "./verifyData/motor-tab-readability-render.js";

// 見る部品（製品のファイル）。drawPart は src/ からの相対か URL を受ける
const DRILL = new URL("../../src/components/analysis/MotorConditionDrill.jsx", import.meta.url).href;

let failures = 0;
const check = (name, ok, detail = "") => {
  if (ok) console.log(`✅ ${name}`);
  else {
    failures++;
    console.error(`❌ ${name} ${detail}`);
  }
};

// 部品を描き、名前の字・「?」の数・吹き出しの字を返す
const draw = (exportName, props) =>
  drawPart(
    DRILL,
    props,
    async (container, view) => {
      const label = container.querySelector(".motor-stat-badge-row-label")?.textContent ?? null;
      const hints = [...container.querySelectorAll(".term-hint__button")];
      let popover = null;
      if (hints[0]) {
        await view.act(() => hints[0].click());
        popover = view.document.querySelector(".term-hint__popover")?.textContent ?? null;
      }
      return { label, hints: hints.length, popover };
    },
    exportName,
  );

const stats = { raceCount: 39, meetCount: 6, fetchFailed: false, scrapedDate: "2026-09-29", statsPeriodStart: "2025-12-17", statsPeriodEnd: "2026-09-25" };
const MEAN_FRESH = "モーターの鮮度とは入れ替えから今までに、このモーターが走った回数と出た節の数";
const MEAN_RANK = "会場内順位とは会場の全モーターを、会場公式サイトの2連率で並べた順位";

{
  const r = await draw("FreshnessBadgeRow", { venueMotorStats: stats });
  check("鮮度: 名前の字は変えず（「?」は名前の外）、「?」は1つ", r.label === `🔧 ${tJa("analysis.motor.freshnessLabel")}` && r.hints === 1, JSON.stringify(r));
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
  check("順位: 名前の字は変えず、「?」は1つ", r.label === `🏆 ${tJa("analysis.motor.venueRankLabel")}` && r.hints === 1, JSON.stringify(r));
  check("順位: 意味 → 集計期間（取得の日まで）だけ（完全一致）", r.popover === `${MEAN_RANK}集計期間: 入れ替えから 2026/09/29 取得まで（会場公式サイトの値）`, String(r.popover));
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
