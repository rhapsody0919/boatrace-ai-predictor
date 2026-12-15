#!/usr/bin/env node
/**
 * レース詳細のモータータブでモーターを選んだ画面（ドリルダウン）: 会場公式サイトの値の断り・優勝戦の記録の数え方は画面の段落でなく「?」の中に書く。単独のモーター調子のページ（embedded でない）は今のまま段落で出す（オーナー 2026-12-15「モーターを選択してドリルダウンしたページも文字が多い」）。
 * 製品の部品（FreshnessBadgeRow・ChampionshipHistorySection）を描き、字を ja で見る（DB・ネット不要）。
 */
import { drawPart } from "./verifyData/motor-tab-readability-render.js";

const DRILL = new URL("../../src/components/analysis/MotorConditionDrill.jsx", import.meta.url).href;
const SECTIONS = new URL("../../src/components/analysis/MotorConditionDrillSections.jsx", import.meta.url).href;

let failures = 0;
const check = (name, ok, detail = "") => {
  if (ok) console.log(`✅ ${name}`);
  else {
    failures++;
    console.error(`❌ ${name} ${detail}`);
  }
};

// 部品の中の「?」を開いて吹き出しの字を返す
const popoverOf = (url, props, name) =>
  drawPart(
    url,
    props,
    async (container, view) => {
      const hint = container.querySelector(".term-hint__button");
      if (hint) await view.act(() => hint.click());
      return {
        hints: container.querySelectorAll(".term-hint__button").length,
        popover: view.document.querySelector(".term-hint__popover")?.textContent ?? null,
        text: container.textContent,
      };
    },
    name,
  );

const stats = { raceCount: 39, meetCount: 6, fetchFailed: false, scrapedDate: "2026-09-29", statsPeriodStart: null, statsPeriodEnd: null };
const ranking = { rank: 3, tied: 1, total: 60, scrapedDate: "2026-09-29" };

{
  const r = await popoverOf(DRILL, { venueMotorStats: stats, venueMotorRanking: ranking, embedded: true }, "FreshnessBadgeRow");
  check("レース詳細のタブ: 鮮度の「?」に、節の終わりにしか変わらない・機力指数や使用履歴と走数が合わないことがある・2連率の切り捨ての断りが入る",
    r.popover?.includes("節の終わりにしか変わりません") && r.popover.includes("走数が合わないことがあります") && r.popover.includes("小数2桁目を切り捨てる"), String(r.popover));
  check("断りの文の頭に絵文字（💡）が残らない", !r.popover?.includes("💡"), String(r.popover));
  check("「?」は1つのまま", r.hints === 1, String(r.hints));
}
{
  const r = await popoverOf(DRILL, { venueMotorStats: stats, venueMotorRanking: null, embedded: true }, "FreshnessBadgeRow");
  check("会場内順位が無ければ、切り捨ての断りは入れない", r.popover?.includes("走数が合わないことがあります") && !r.popover.includes("切り捨てる"), String(r.popover));
}
{
  const r = await popoverOf(DRILL, { venueMotorStats: stats, venueMotorRanking: ranking }, "FreshnessBadgeRow");
  check("単独のページ（embedded でない）の鮮度の「?」は今のまま（断りは入れない）", r.popover?.includes("節の終わりにしか変わりません") && !r.popover.includes("走数が合わないことがあります"), String(r.popover));
}
{
  const wins = { wins: [{ raceId: "2026-09-01-16-12", date: "9/1", playerName: "選手 1" }], fetchFailed: false, generationStart: "2025-12-17" };
  const e = await popoverOf(SECTIONS, { championshipHistory: wins, embedded: true }, "ChampionshipHistorySection");
  check("レース詳細のタブ: 優勝戦の記録の数え方は見出しの「?」の中で、画面の段落には出さない",
    e.hints === 1 && e.popover?.includes("優勝戦」と判定されたレース") && !e.text.includes("優勝戦」と判定されたレース"), JSON.stringify(e));
  const s = await popoverOf(SECTIONS, { championshipHistory: wins }, "ChampionshipHistorySection");
  check("単独のページは今のまま段落で出す（「?」は足さない）", s.hints === 0 && s.text.includes("優勝戦」と判定されたレース"), JSON.stringify(s));
}

if (failures > 0) {
  console.error(`verify-motor-drill-embedded-notes: ${failures} 件失敗`);
  process.exit(1);
}
console.log("verify-motor-drill-embedded-notes: OK");
