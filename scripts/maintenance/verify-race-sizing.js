/**
 * レースボードの部品の大きさの表（src/pure/raceSizing.js）の整合: 既定の段が最小以上・最大以下で、
 * 12/23 の測り（幅638px・題を含む高さ）の部品は既定の枠（52h−12px）が中身を切らない。
 */
import { raceSizing } from "../../src/pure/raceSizing.js";
import { MY_RACE_CARDS } from "../../src/pure/myRaceParts.js";

const fail = [];
for (const card of MY_RACE_CARDS) {
  const s = raceSizing(card);
  if (!(s.minH <= s.defH && s.defH <= s.maxH)) fail.push(`${card}: 段が minH ${s.minH} ≤ defH ${s.defH} ≤ maxH ${s.maxH} でない`);
}
// 12/23 本番（戸田6R・1440px・幅638px）の測りの高さ（px）。既定の枠がこれ以上
const MEASURED = {
  "myRace.before": 449, "myRace.period.winRate": 483, "myRace.period.trend": 533, "myRace.meet.score": 441, "myRace.meet.st": 432, "myRace.meet.rank": 576,
  "myRace.motor.top2Rate": 588, "myRace.motor.trend": 632, "myRace.course.avgSt": 557, "myRace.course.firstRate": 837, "myRace.course.top2Rate": 610,
  "myRace.course.stats": 889, "myRace.venue.tendency": 566, "myRace.entry.course": 541, "myRace.recent10": 343, "myRace.bet.similarTop": 234,
  "myRace.bet.manshu": 288, "myRace.bet.ticket": 425, "myRace.ai.finish": 437, "myRace.ai.firstSecond": 662,
};
for (const [card, px] of Object.entries(MEASURED)) {
  const frame = raceSizing(card).defH * 52 - 12;
  if (frame < px) fail.push(`${card}: 既定の枠 ${frame}px が中身 ${px}px より低い（切れる）`);
  if (frame - px >= 52) fail.push(`${card}: 既定の枠 ${frame}px が中身 ${px}px より1段以上高い（空く）`);
}
if (fail.length) {
  console.error(fail.join("\n"));
  process.exit(1);
}
console.log(`OK: レースボードの既定の段（${MY_RACE_CARDS.length}部品の範囲、測りの${Object.keys(MEASURED).length}部品の高さ）`);
