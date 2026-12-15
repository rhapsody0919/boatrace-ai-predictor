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
  const r = await popoverOf(DRILL, { venueMotorStats: stats, embedded: true }, "FreshnessBadgeRow");
  check("レース詳細のタブ: 鮮度の「?」に、会場公式の値は節の終わりにしか更新されず機力指数や使用履歴と走数が合わないことがある、の断りが入る",
    r.popover?.includes("走数が合わないことがあります"), String(r.popover));
  check("断りの文の頭に絵文字（💡）が残らない", !r.popover?.includes("💡"), String(r.popover));
  check("「?」は1つのまま", r.hints === 1, String(r.hints));
}
{
  const r = await popoverOf(DRILL, { venueMotorStats: stats }, "FreshnessBadgeRow");
  check("単独のページ（embedded でない）の鮮度の「?」は今のまま（断りは入れない）", r.popover?.includes("節の終わりにしか変わりません") && !r.popover.includes("走数が合わないことがあります"), String(r.popover));
}
{
  const r = await popoverOf(DRILL, { venueMotorStats: { ...stats, raceCount: null, meetCount: null }, embedded: true }, "FreshnessBadgeRow");
  check("走数も節数も無ければ鮮度の行ごと出ない（そのとき断りは段落で残す。DrillView が分ける）", r.hints === 0 && r.popover === null, JSON.stringify(r));
}
{
  const r = await popoverOf(DRILL, { venueMotorRanking: ranking, embedded: true }, "VenueRankBadgeRow");
  check("レース詳細のタブ: 順位に添えた2連率の切り捨ての断りは、会場内順位の行の「?」の中", r.hints === 1 && r.popover?.includes("小数2桁目を切り捨てる"), JSON.stringify(r));
  const o = await popoverOf(DRILL, { venueMotorRanking: ranking }, "VenueRankBadgeRow");
  check("単独のページの順位の「?」は今のまま（切り捨ての断りは入れない）", o.hints === 1 && !o.popover?.includes("切り捨てる"), JSON.stringify(o));
}
{
  const wins = { wins: [{ raceId: "2026-09-01-16-12", date: "9/1", playerName: "選手 1" }], fetchFailed: false, generationStart: "2025-12-17" };
  const e = await popoverOf(SECTIONS, { championshipHistory: wins, embedded: true }, "ChampionshipHistorySection");
  check("レース詳細のタブ: 優勝戦の記録の数え方は見出しの「?」の中で、画面の段落には出さない",
    e.hints === 1 && e.popover?.includes("優勝戦」と判定されたレース") && !e.text.includes("優勝戦」と判定されたレース"), JSON.stringify(e));
  const s = await popoverOf(SECTIONS, { championshipHistory: wins }, "ChampionshipHistorySection");
  check("単独のページは今のまま段落で出す（「?」は足さない）", s.hints === 0 && s.text.includes("優勝戦」と判定されたレース"), JSON.stringify(s));
}
{
  // 鮮度の行が出ないとき（取得失敗・行なし）でも、順位があれば断りは段落で残る。切り捨ての断りは順位の「?」にあるので段落には入れない
  const failed = { raceCount: null, meetCount: null, fetchFailed: true };
  const e = await popoverOf(DRILL, { venueMotorStats: failed, venueMotorRanking: ranking, withRounding: false }, "OfficialSnapshotNote");
  check("取得失敗でも順位があれば、節の終わりにしか更新されない断りが段落で出る（切り捨ての断りは段落に入れない）",
    e.text.includes("走数が合わないことがあります") && !e.text.includes("小数2桁目を切り捨てる"), JSON.stringify(e));
  const n = await popoverOf(DRILL, { venueMotorStats: null, venueMotorRanking: null, withRounding: false }, "OfficialSnapshotNote");
  check("鮮度も順位も無ければ断りは出ない", n.text === "", JSON.stringify(n));
}

if (failures > 0) {
  console.error(`verify-motor-drill-embedded-notes: ${failures} 件失敗`);
  process.exit(1);
}
console.log("verify-motor-drill-embedded-notes: OK");
