#!/usr/bin/env node
/**
 * モーターのドリルダウンの1着率のカード: 値の字は変えず、下に母数「N走中」、名前の外に「?」を1つ置き、開くと意味 → 「集計期間: …」（会場公式サイトの値）→ 読み方「下の推移の図の1着率は当サイトの集計の値で…」を出す。推移の図に1着率の線が無ければ読み方の段は出さない。帯の注は1文で会場公式サイトの値を名指す（M2 2c、オーナー承認 2026-12-11）。
 * 製品の部品（DrillRecordCards・OfficialSnapshotNote）を描き、字を ja で完全一致で見る（DB・ネット不要）。
 */
import { drawPart } from "./verifyData/motor-tab-readability-render.js";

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

// 1着率のカードの値・母数・名前・「?」の数・吹き出しの字を返す
const drawCards = (props) =>
  drawPart(
    DRILL,
    props,
    async (container, view) => {
      const cards = [...container.querySelectorAll(".motor-record-stat-card")];
      const card = cards.find((c) => c.querySelector(".motor-record-stat-label")?.textContent.startsWith("1着率")) ?? null;
      const hints = card ? [...card.querySelectorAll(".term-hint__button")] : [];
      let popover = null;
      if (hints[0]) {
        await view.act(() => hints[0].click());
        popover = view.document.querySelector(".term-hint__popover")?.textContent ?? null;
      }
      return {
        cards: cards.length,
        value: card?.querySelector(".motor-record-stat-value")?.textContent ?? null,
        sub: card?.querySelector(".motor-record-stat-sub")?.textContent ?? null,
        hints: hints.length,
        allHints: container.querySelectorAll(".term-hint__button").length,
        popover,
      };
    },
    "DrillRecordCards",
  );

const stats = {
  raceCount: 39, meetCount: 6, firstPlaceCount: 4, finalCount: 1, championshipCount: 0,
  fetchFailed: false, scrapedDate: "2026-09-29", statsPeriodStart: "2025-12-17", statsPeriodEnd: "2026-09-25",
};
const MEAN = "1着率とはこのモーターが1着になった回数を、走った回数で割った割合";
const READ = "下の推移の図の1着率は当サイトの集計の値で、このカードの会場公式サイトの値と違うことがあります。";

{
  const r = await drawCards({ venueMotorStats: stats, trendHas1: true });
  check("値の字は変えない（4÷39＝10.3%）", r.value === "10.3%", JSON.stringify(r));
  check("値の下に母数「39走中」", r.sub === "39走中", JSON.stringify(r));
  check("「?」は1着率のカードに1つだけ（優出・優勝には足さない）", r.hints === 1 && r.allHints === 1, JSON.stringify(r));
  check("「?」: 意味 → 集計期間（締め日の範囲と取得の日）→ 読み方（完全一致）",
    r.popover === `${MEAN}集計期間: 2025/12/17〜2026/09/25（会場公式サイトの値。2026/09/29 取得）${READ}`, String(r.popover));
}
{
  const r = await drawCards({ venueMotorStats: stats, trendHas1: false });
  check("推移の図に1着率の線が無ければ、読み方の段（図の1着率を指す）を出さない", r.popover === `${MEAN}集計期間: 2025/12/17〜2026/09/25（会場公式サイトの値。2026/09/29 取得）`, String(r.popover));
}
{
  const r = await drawCards({ venueMotorStats: { ...stats, scrapedDate: null }, trendHas1: true });
  check("取得の日が無ければ集計期間の行を出さない", r.popover !== null && !r.popover.includes("集計期間") && r.popover.endsWith(READ), String(r.popover));
}
{
  const r = await drawCards({ venueMotorStats: { ...stats, firstPlaceCount: null } });
  check("1着の数が無ければ1着率のカードも「?」も出さない", r.value === null && r.allHints === 0 && r.cards === 2, JSON.stringify(r));
}
{
  const note = await drawPart(DRILL, { venueMotorStats: stats, venueMotorRanking: null }, async (container) => container.textContent, "OfficialSnapshotNote");
  check("帯の注は1文で、会場公式サイトの値を名指し、機力指数は上・使用履歴は下と書く",
    note === "💡 モーター鮮度・会場内順位・優出数・優勝数・1着率は会場公式サイトの値で、節の終わりにしか更新されないため、上の機力指数・下の使用履歴と走数が合わないことがあります。", String(note));
}

if (failures > 0) {
  console.error(`verify-motor-drill-first-place-card: ${failures} 件 NG`);
  process.exit(1);
}
console.log("verify-motor-drill-first-place-card: OK");
