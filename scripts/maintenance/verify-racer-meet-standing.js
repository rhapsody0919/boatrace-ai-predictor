/**
 * 選手ページの「今節」の段（src/pure/racerMeetStanding.js）の順位・準優の目安・目安までの差・なぞりの棒の選び方を、作り物の節の走で固定する。
 *
 * 守ること:
 * - 棒は順位の対象（途中帰郷・賞典除外を除く）の得点率の高い順。その選手の位置（meIndex）と順位
 * - 目安は今節タブと同じ「slots 位の得点率」。まだ1走もしていない選手がいる間は出さない（BOA-690）。予選の後は出す
 * - 目安までの差は小数2桁に丸めた値どうしの引き算（画面の 8.17 − 6.40 と合う）
 * - 男女Ｗ優勝戦の節（seriesRacerIds）は既定の枠が12
 * - 順位の対象にいない選手は null（段を出さない）
 * - 基準のレース: 今日まだ結果の無い走。全部終わったら {今日}-{会場}-99（最後の走を基準にするとその走と後の結果が落ちる）
 * - SG と G2 の併催（seriesBoards）は、その選手の開催の母集団・枠数に差し替え、G2 は優勝戦の目安
 * - 予選の後かは今節タブと同じ countsForSeriesScore（予選の終わりの翌日の特別選抜戦は予選の後）
 * - 準優の線が同率で割れるとき（節のページの borderTieOf と同じ）、同率の人数・残る席。本人の棒は同率の塊の先頭
 * - 今日の走が全部終わった架空の -99 が予選の最終日なら予選の後。今の目安のままなら残りの予選で要る点
 * - なぞった位置（0〜1）から棒の番号を選ぶ。端は範囲に収める
 *
 * 使い方: node scripts/maintenance/verify-racer-meet-standing.js
 */
import { racerMeetStandingOf, barIndexAt, baseRaceIdOf } from "../../src/pure/racerMeetStanding.js";

let failed = 0;
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed += 1;
  console.log(`${ok ? "OK  " : "NG  "}${name}${ok ? "" : `\n    期待 ${JSON.stringify(expected)}\n    実際 ${JSON.stringify(actual)}`}`);
}

// 1走の行。boatNumber=1 の艇が finish 着（rank<finish> に 1 を入れ、残りの着に他の艇を詰める）
function run(racerId, raceNo, finish, stage = "予選") {
  const ranks = {};
  const others = [2, 3, 4, 5, 6];
  for (let pos = 1; pos <= 6; pos++) ranks[`rank${pos}`] = pos === finish ? 1 : others.shift();
  return {
    racerId,
    playerName: `選手${racerId}`,
    raceId: `2026-11-27-08-${String(raceNo).padStart(2, "0")}`,
    raceStage: stage,
    boatNumber: 1,
    ...ranks,
  };
}

// 20人。選手 i は1走目に着 ((i-1)%6)+1、選手1〜10 は2走目に1着（得点率が分かれる）
function boardOf(extra = {}) {
  const entries = [];
  for (let i = 1; i <= 20; i++) {
    entries.push(run(i, 1, ((i - 1) % 6) + 1));
    if (i <= 10) entries.push(run(i, 2, 1));
  }
  return { entries, semifinalSlots: 18, currentStage: "予選", notYetStartedRacerIds: [], ...extra };
}

const RID = "2026-11-27-08-12";
const base = racerMeetStandingOf(boardOf(), 3, RID);
check("棒は得点率の高い順", base.bars.map((b) => b.rate).every((r, i, a) => i === 0 || a[i - 1] >= r), true);
check("棒の数は順位の対象の人数", base.bars.length, 20);
// 選手3 は 3着(6点)＋1着(10点)＝8.00。10.00 が4人（選手1・7・13・19）・9.00 が2人なので同率の7位（同率の選手9・14・20 より先に並ぶ）
check("その選手の棒の位置と順位", [base.meIndex, base.bars[base.meIndex].racerId, base.bars[base.meIndex].rank, base.bars[base.meIndex].rate], [6, "3", 7, 8]);
check("目安は18位の得点率", base.border, base.bars[17].rate);
check(
  "目安までの差は2桁に丸めた値どうしの引き算",
  base.gap,
  Math.round((Math.round(base.bars[base.meIndex].rate * 100) / 100 - Math.round(base.border * 100) / 100) * 100) / 100,
);
check("棒の高さの上限は10", base.yMax, 10);

check(
  "まだ走っていない選手がいる予選中は目安を出さない",
  racerMeetStandingOf(boardOf({ notYetStartedRacerIds: [99] }), 3, RID).border,
  null,
);
check(
  "予選の後は目安を出す（予選の終了時点）",
  racerMeetStandingOf(boardOf({ notYetStartedRacerIds: [99], currentStage: "準優勝戦" }), 3, RID).prelimOver,
  true,
);
check("人数が枠より少なければ目安は無い", racerMeetStandingOf(boardOf({ semifinalSlots: 30 }), 3, RID).border, null);
check("途中帰郷の選手は null", racerMeetStandingOf(boardOf({ withdrawnRacerIds: [3] }), 3, RID), null);
check("節にいない選手は null", racerMeetStandingOf(boardOf(), 999, RID), null);
check("board が無ければ null", racerMeetStandingOf(null, 3), null);

const split = racerMeetStandingOf(
  boardOf({ semifinalSlots: undefined, seriesRacerIds: Array.from({ length: 14 }, (_, i) => i + 1) }),
  3,
  RID,
);
check("男女Ｗ優勝戦の節は同じシリーズの選手だけ・既定の枠は12", [split.bars.length, split.slots], [14, 12]);

check("残りの予選は board の数", racerMeetStandingOf(boardOf({ remainingPrelimRunsByRacer: { 3: 2 } }), 3, RID).remaining, 2);

check(
  "予選の終わりの翌日の特別選抜戦は予選の後（今節タブと同じ判定）",
  racerMeetStandingOf(boardOf({ currentStage: "特別選抜戦", prelimEndRaceId: "2026-11-27-08-02" }), 3, "2026-11-28-08-11").prelimOver,
  true,
);
check("予選中は予選の後でない", base.prelimOver, false);

// 併催: 選手1〜14 が SG（準優18枠）、15〜20 が G2（優勝戦の6枠）
const joint = boardOf({
  seriesBoards: [
    { key: "sg", goal: "semifinal", racerIds: Array.from({ length: 14 }, (_, i) => i + 1), slots: 18, prelimEndRaceId: null },
    { key: "g2", goal: "final", racerIds: [15, 16, 17, 18, 19, 20], slots: 6, prelimEndRaceId: null },
  ],
});
const g2 = racerMeetStandingOf(joint, 15, RID);
check("併催の G2 の選手は G2 の6人で順位を振り、優勝戦の目安", [g2.bars.length, g2.slots, g2.goal, g2.border === g2.bars[5].rate], [6, 6, "final", true]);
const sg = racerMeetStandingOf(joint, 3, RID);
check("併催の SG の選手は SG の14人（18枠に届かないので目安なし）", [sg.bars.length, sg.goal, sg.border], [14, "semifinal", null]);

check(
  "基準のレース: まだ結果の無い走",
  baseRaceIdOf([{ raceId: "2026-11-27-08-05", finish: "2着" }, { raceId: "2026-11-27-08-09", finish: null }]),
  "2026-11-27-08-09",
);
check(
  "基準のレース: 全部終わったら今日の会場の -99",
  baseRaceIdOf([{ raceId: "2026-11-27-08-05", finish: "2着" }, { raceId: "2026-11-27-08-07", finish: "1着" }]),
  "2026-11-27-08-99",
);

// 選手1〜15 が1着（10.00）、16〜20 が2着（8.00）で同率の16位が5人。18枠なら残る席は3
const tieBoard = {
  entries: Array.from({ length: 20 }, (_, i) => run(i + 1, 1, i < 15 ? 1 : 2)),
  semifinalSlots: 18,
  currentStage: "予選",
  notYetStartedRacerIds: [],
};
const tie = racerMeetStandingOf(tieBoard, 20, RID);
check("線が同率で割れる: 16位が5人・残る席3", tie.tie, { rank: 16, tied: 5, seats: 3 });
check("本人の棒は同率の塊の先頭（16本目）", [tie.meIndex, tie.bars[tie.meIndex].racerId], [15, "20"]);
check("割れていなければ tie は null", base.tie, null);
check(
  "今日の走が全部終わった -99 が予選の最終日なら予選の後",
  racerMeetStandingOf(boardOf({ prelimEndRaceId: "2026-11-27-08-10" }), 3, "2026-11-27-08-99").prelimOver,
  true,
);
// 選手3 は 16点・2走、目安 6.00 前後。残り1走なら 目安×3 − 16 を切り上げた点
const need = racerMeetStandingOf(boardOf({ remainingPrelimRunsByRacer: { 3: 1 } }), 3, RID);
check("今の目安のままなら残りの予選で要る点", need.needed, Math.max(0, Math.ceil(need.border * 3 - 16 - 1e-9)));

check("なぞり: 左端は0", barIndexAt(0, 52), 0);
check("なぞり: 右端は最後の棒", barIndexAt(1, 52), 51);
check("なぞり: はみ出しても範囲に収める", [barIndexAt(-0.2, 52), barIndexAt(1.3, 52)], [0, 51]);
check("なぞり: 3本目の中ほど", barIndexAt(2.5 / 52, 52), 2);
check("なぞり: 棒が無ければ -1", barIndexAt(0.5, 0), -1);

if (failed > 0) {
  console.error(`\n${failed} 件が期待と違う`);
  process.exit(1);
}
console.log("\nすべて期待どおり");
