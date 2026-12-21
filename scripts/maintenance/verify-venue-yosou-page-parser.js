/**
 * 徳山・三国の出走表のページのパーサー（scripts/lib/venueYosouPageParser.js）が、選手コメント・モーター評価（徳山）・評価と履歴（三国）を取り出し、想定外を unrecognized にすることを守る。
 *
 * 取得先・DB に接続しない。fixture は 2026-12-08 のライブのページの td の class・画像の名・入れ子の形を写し、
 * 選手名・コメントの文は架空に置き換えた（公開の repo に他者のコメントの文を入れない）。
 *
 * 実行: node scripts/maintenance/verify-venue-yosou-page-parser.js
 */
import assert from "node:assert/strict";

import { VENUE_YOSOU_STATUSES, parseMikuniGroupSyussou, parseTokuyamaSyussou } from "../lib/venueYosouPageParser.js";

const img = (n) => (n ? `<img src="/modules/yosou/images/ico-mark-${n}.png">` : "");
const tokuyamaBoat = (b, toban, motor, text, [s, n, t]) => `<tr class='odd'> <td class='col1 icon_mark ' rowspan='3'>${img("01")}</td> <td class='col2 waku tei_color${b}' rowspan='3'>${b}</td> <td class='col3' rowspan='3'><ul class='com-racer-info'><li class='com-toban'>A1/${toban}</li><li class='com-rname'><a href='#'>架空 選手</a></li></ul></td> <td class='col8' rowspan='3'><a href='javascript: void(0);' data-url='/modules/datafile/?page=index_motor_hist&motor_no=${motor}'>${motor}</a><br/>36.2</td> <td class='col10 comment' rowspan='3'>${text}</td> <td class='col11'>出足：${img(s)}</td> <td class='col13' rowspan='3'>10</td> </tr> <tr class='odd'> <td class='col11-2'>伸足：${img(n)}</td> </tr> <tr class='odd'> <td class='col11-3'>回足：${img(t)}</td> </tr>`;
const tokuyama = (boats) => `<table class='c_table syussou'><tbody>${boats.join("\n")}</tbody></table>`;

const six = [1, 2, 3, 4, 5, 6].map((b) => tokuyamaBoat(b, String(4000 + b), 10 + b, `架空の文${b}。`, ["02", b === 1 ? "01" : "02", b === 6 ? "03" : ""]));
const t = parseTokuyamaSyussou(tokuyama(six));
assert.equal(t.status, VENUE_YOSOU_STATUSES.ok, JSON.stringify(t.anomalies));
assert.deepEqual(t.boats[0], { boat: 1, racerId: "4001", grade: "A1", motorNumber: 11, comment: "架空の文1。", marks: { start: "○", stretch: "◎", turn: null } });
assert.deepEqual(t.boats[5].marks, { start: "○", stretch: "○", turn: "△" }, "前の艇の回足を読まない");
assert.equal(parseTokuyamaSyussou("<html>開催なし</html>").status, VENUE_YOSOU_STATUSES.noData);
assert.equal(parseTokuyamaSyussou(tokuyama(six.slice(0, 5))).status, VENUE_YOSOU_STATUSES.unrecognized, "5艇");
const unknownMark = parseTokuyamaSyussou(tokuyama([tokuyamaBoat(1, "4001", 11, "x", ["09", "", ""]), ...six.slice(1)]));
assert.equal(unknownMark.status, VENUE_YOSOU_STATUSES.unrecognized, "知らない印");

const mikuniBoat = (b, toban, icon, text, hist) => `<tbody> <tr> <td class='col1 icon_mark ' rowspan='2'>${icon ? `<img src="/cdn/pc/images/yosou/icon_${icon}.png">` : ""}</td> <td class='col2 waku tei_color${b}' rowspan='2'>${b}</td> <td class='col3' rowspan='2'><ul class='com-racer-info'><li class='com-toban'><span class='par-ico_kyubetu col-kyu_B1'>B1</span>/${toban}</li></ul></td> <td class='col10' rowspan='2'>${text}<div class='comment_history'> <a href='#'>過去コメント</a> <div class='js-lightbox-target'> <table class='par-table01 normal history'> <tbody> ${hist.map(([d, x]) => `<tr> <th class='col1'>${d}</th> <td class='col2' ><p>${x}</p></td> </tr>`).join(" ")} </tbody> </table> </div></div> </td> </tr> </tbody>`;
const mikuni = [1, 2, 3, 4, 5, 6].map((b) => mikuniBoat(b, String(3000 + b), b <= 4 ? b : null, `架空${b}`, [["2026/12/08", `架空${b}`], ["2026/12/07", "前の日の架空"]]));
const k = parseMikuniGroupSyussou(mikuni.join("\n"));
assert.equal(k.status, VENUE_YOSOU_STATUSES.ok, JSON.stringify(k.anomalies));
assert.deepEqual(k.boats[3], {
  boat: 4,
  racerId: "3004",
  grade: "B1",
  evaluation: "×",
  comment: "架空4",
  history: [{ date: "2026-12-08", text: "架空4" }, { date: "2026-12-07", text: "前の日の架空" }],
});
assert.equal(k.boats[4].evaluation, null, "空欄の評価");
assert.equal(parseMikuniGroupSyussou(mikuni.slice(0, 4).join("")).status, VENUE_YOSOU_STATUSES.unrecognized);

console.log("OK: 徳山・三国の出走表のページのパーサー（コメント・モーター評価・評価・履歴・想定外の扱い）");
