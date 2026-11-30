/**
 * 選手ページの「今節」の段（src/pure/racerMeetStanding.js）の順位・準優の目安・目安までの差・なぞりの棒の選び方を、作り物の節の走で固定する。
 *
 * 守ること:
 * - 棒は順位の対象（途中帰郷・賞典除外を除く）の得点率の高い順。その選手の位置（meIndex）と順位
 * - 目安は今節タブと同じ「slots 位の得点率」。まだ1走もしていない選手がいる間は出さない（BOA-690）。予選の後は出す
 * - 目安までの差は小数2桁に丸めた値どうしの引き算（画面の 8.17 − 6.40 と合う）
 * - 男女Ｗ優勝戦の節（seriesRacerIds）は既定の枠が12
 * - 順位の対象にいない選手は null（段を出さない）
 * - なぞった位置（0〜1）から棒の番号を選ぶ。端は範囲に収める
 *
 * 使い方: node scripts/maintenance/verify-racer-meet-standing.js
 */
import { racerMeetStandingOf, barIndexAt } from "../../src/pure/racerMeetStanding.js";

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

const base = racerMeetStandingOf(boardOf(), 3);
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
  racerMeetStandingOf(boardOf({ notYetStartedRacerIds: [99] }), 3).border,
  null,
);
check(
  "予選の後は目安を出す（予選の終了時点）",
  racerMeetStandingOf(boardOf({ notYetStartedRacerIds: [99], currentStage: "準優勝戦" }), 3).prelimOver,
  true,
);
check("人数が枠より少なければ目安は無い", racerMeetStandingOf(boardOf({ semifinalSlots: 30 }), 3).border, null);
check("途中帰郷の選手は null", racerMeetStandingOf(boardOf({ withdrawnRacerIds: [3] }), 3), null);
check("節にいない選手は null", racerMeetStandingOf(boardOf(), 999), null);
check("board が無ければ null", racerMeetStandingOf(null, 3), null);

const split = racerMeetStandingOf(
  boardOf({ semifinalSlots: undefined, seriesRacerIds: Array.from({ length: 14 }, (_, i) => i + 1) }),
  3,
);
check("男女Ｗ優勝戦の節は同じシリーズの選手だけ・既定の枠は12", [split.bars.length, split.slots], [14, 12]);

check("残りの予選は board の数", racerMeetStandingOf(boardOf({ remainingPrelimRunsByRacer: { 3: 2 } }), 3).remaining, 2);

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
