// 守るもの: モーターの推移の図の「優勝」「優出」の印の位置。ほかの艇の線にかからなければ点の上、上にだけ線があれば下へ逃がし、下にも線がある・下端を越えるなら上のまま
import { finalMarkBaseline, valueOnLine } from "../../src/pure/motorFinalMark.js";

const cases = [
  ["線が無い: 上", [100, [], 300], 91],
  ["上に近い線（点の12px上）: 下へ", [100, [88], 300], 117],
  ["上にも下にも線: 上のまま", [100, [88, 115], 300], 91],
  ["上に線があるが下端を越える: 上のまま", [100, [88], 110], 91],
  ["遠い線は無視: 上", [100, [60, 150], 300], 91],
];
let bad = 0;
for (const [name, args, want] of cases) {
  const got = finalMarkBaseline(...args);
  if (got !== want) { console.error(`NG: ${name}: ${got}（期待 ${want}）`); bad += 1; }
}
// 線の値: その日の点・点と点の間の直線・系列の外
const series = [{ date: "2026-09-01", value: 30 }, { date: "2026-09-11", value: 40 }];
const lineCases = [["その日の点", "2026-09-01", 30], ["点と点の間（5日目）", "2026-09-06", 35], ["系列の前", "2026-08-30", null], ["系列の後", "2026-09-20", null]];
for (const [name, date, want] of lineCases) {
  const got = valueOnLine(series, date);
  if (got !== want) { console.error(`NG: valueOnLine ${name}: ${got}（期待 ${want}）`); bad += 1; }
}
if (bad) process.exit(1);
console.log("verify-motor-final-mark: OK");
