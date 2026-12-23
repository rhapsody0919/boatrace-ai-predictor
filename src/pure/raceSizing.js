import { ENTRY_TABLE_CARD } from "./myEntryRows.js";

// レースボードの部品ごとの最小・既定・最大（列・段）。1段=52px（40+12）、枠の高さ=52h−12。案で根拠なし、撮りで見て直す（part-sizes-draft、取りまとめ 2026-12-19）
// 直前情報は 6号艇まで切れない 8段（visual-designer 2026-12-20 P1）、期別は図・級・注記で 9段（最小も）
const WIDE_PART = { minW: 6, minH: 6, defH: 8, maxW: 12, maxH: 12 };
const w = (over) => ({ ...WIDE_PART, ...over });

// 既定の段は 12/23 の本番（戸田6R・1440px・幅638px）の測りで、中身の高さ（題を含む）に合わせた。足りず切れる・余って空く部品を直した（取りまとめ 12/23 依頼3 (C)）。
// データ無し・未公開の状態で測った部品（オッズ・ピットレポート・AI アラート・出走表）は据え置き
const BY_CARD = {
  "myRace.before": w({ minH: 8, defH: 9, maxW: 8 }), // 4列の表は全幅にしても右が空くだけ（ファン評価 P3）
  // スタートは表＋スタート展示の図で約 830px（52h−12px ≥ 中身 → 16段。visual-designer 12/21 P1。defH 10・maxH 12 では図が入らなかった）
  "myRace.before.start": w({ minH: 8, defH: 16, maxW: 8, maxH: 16 }),
  // 水面は 4列まで縮めると気象の5枚が折り返して高さを超えるので minW 5
  "myRace.before.water": { minW: 5, minH: 6, defH: 6, maxW: 8, maxH: 10 },
  "myRace.recent10": w({ defH: 7 }),
  // 今節の順位表は幅638px で約576px → 12段（幅1254px では注記が横に収まり約512px・10段）。6艇の行が切れない最小は 8段、注記が下に回って伸びるので maxH 16
  "myRace.meet.rank": w({ minW: 4, minH: 8, defH: 12, maxH: 16 }),
  "myRace.meet.score": w({ minW: 4, minH: 4, defH: 9 }),
  "myRace.meet.st": w({ minW: 4, minH: 4, defH: 9 }),
  "myRace.motor.trend": w({ defH: 13, maxH: 16 }),
  "myRace.motor.top2Rate": w({ defH: 12 }),
  "myRace.motor.top3Rate": w({ defH: 12 }),
  "myRace.course.stats": w({ defH: 18, maxH: 20 }),
  "myRace.course.firstRate": w({ defH: 17, maxH: 18 }),
  "myRace.course.top2Rate": w({ defH: 12 }),
  "myRace.course.top3Rate": w({ defH: 12 }),
  "myRace.course.avgSt": w({ defH: 11 }),
  // レース詳細の5部品: 幅 638px の撮りで まくられ・差され／逃げシミュレーション 348px → 7段、進入 525px → 11段、会場×枠番 約566px → 12段。
  // ピットレポートは未公開・対象外の注記だけだと 77px、公開済みだと約 1120px（22段）なので、既定は 8段・全幅（visual-designer 12/21 P1: 5段だと公開済みの本題が2〜3行しか見えない）にして、残りは本体のスクロールで読ませる。最小は注記が入る 3段
  "myRace.nige.loss": w({ minH: 7, defH: 7 }),
  "myRace.nige.sim": w({ minH: 7, defH: 7 }),
  "myRace.entry.course": w({ minH: 8, defH: 11, maxH: 16 }),
  "myRace.venue.tendency": w({ minH: 8, defH: 12, maxH: 16 }),
  "myRace.pit.report": w({ minH: 3, defW: 12, defH: 8, maxH: 22 }),
  "myRace.odds": w({ minW: 6, minH: 10, defW: 12, defH: 14, maxW: 12, maxH: 24 }),
  "myRace.bet.similarTop": w({ minH: 4, defH: 5 }),
  "myRace.bet.manshu": w({ minH: 4, defH: 6 }),
  "myRace.bet.ticket": w({ defH: 9 }),
  "myRace.ai.finish": w({ defH: 9 }),
  "myRace.ai.firstSecond": w({ defH: 13, maxH: 16 }),
  [ENTRY_TABLE_CARD]: w({ minW: 8, defH: 10, maxH: 16 }),
};
// 期別（4列×8段では注記が半分切れた、4b の審査。推移は図が高く 11段）
const PERIOD = { minW: 4, minH: 9, defH: 10, maxW: 8, maxH: 12 };

/** card → { minW, minH, defW?, defH, maxW, maxH } */
export const raceSizing = (card) => {
  if (card === "myRace.period.trend") return { ...PERIOD, defH: 11 };
  if (card.startsWith("myRace.period.")) return PERIOD;
  return BY_CARD[card] ?? WIDE_PART;
};
