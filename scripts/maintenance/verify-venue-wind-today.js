// 会場ページの今日の風の上乗せ（venueWindToday）が、本当の方位・表の行・答えの1文の種類（判定の語は偶然の幅を超えた区分だけ）を正しく組むこと
import assert from "node:assert/strict";
import { compassKeyOf, venueWindToday, windTodayLeadKind } from "../../src/pure/venueWindToday.js";

// 本当の方位 k = (矢印の番号 − offset) mod 16: 住之江（offset 4）の矢印「東」（追い風）は北の風、戸田（offset 7）の矢印「北」は (0 − 7) mod 16 = 9 で南南西。
// src/utils/windDirection.js の trueWindDirection と全24会場×16方位で一致することは手元で確かめた（2026-12-06）
assert.equal(compassKeyOf(12, "東"), "n", "住之江の矢印の東は北の風");
assert.equal(compassKeyOf(2, "北"), "ssw", "戸田の矢印の北は南南西の風");
assert.equal(compassKeyOf(5, "南西"), "sw", "offset 0 の会場はそのまま");
assert.equal(compassKeyOf(12, "無風"), null, "16方位の名でなければ null");
assert.equal(compassKeyOf(99, "北"), null, "会場が分からなければ null");

const view = {
  venueRate: 62.6,
  venueN: 9000,
  period: { from: "2020-02", to: "2026-09" },
  rows: [
    { key: "head_strong", n: 398, rate: 55.0, diff: -7.6, dir: "few", reference: true, hidden: false },
    { key: "head", n: 1500, rate: 58.0, diff: -4.6, dir: "low", reference: false, hidden: false },
    { key: "calm_cross", n: 5000, rate: 63.0, diff: 0.4, dir: "unclear", reference: false, hidden: false },
    { key: "tail_strong", n: 130, hidden: true },
  ],
};
const latest = (over) => ({ raceNumber: 7, windDirection: "西", windSpeed: 5, waveHeight: 3, sector: "head_strong", isLastRace: false, ...over });

const today = venueWindToday(latest(), view, 12);
assert.deepEqual(
  { race: today.raceNumber, kind: today.kind, speed: today.speed, compass: today.compass, sector: today.sector, row: today.row.key },
  { race: 7, kind: "head", speed: 5, compass: "s", sector: "head_strong", row: "head_strong" },
  "住之江の矢印の西 5m は向かい風・強、本当の方位は南",
);
assert.equal(today.isLastRace, false, "最終レースでなければ次のレースの断りを出す");
assert.equal(venueWindToday(latest({ isLastRace: true }), view, 12).isLastRace, true, "最終レースの値なら「次のレースまで」と言わない");
assert.equal(venueWindToday(null, view, 12), null, "直前情報が無ければ出さない");
assert.equal(venueWindToday(latest({ sector: null }), view, 12), null, "区分が分からなければ出さない");
assert.equal(venueWindToday(latest(), null, 12), null, "表が無ければ出さない");
assert.equal(venueWindToday(latest({ sector: "tail" }), view, 12), null, "表に行の無い区分なら出さない");
assert.equal(venueWindToday(latest({ sector: "tail_strong" }), view, 12).row.hidden, true, "件数だけの行も今日の区分として返す");

assert.equal(windTodayLeadKind(view.rows[0]), "plain", "参考値は判定の語を使わない");
assert.equal(windTodayLeadKind(view.rows[1]), "low", "偶然の幅を超えた区分だけ低い");
assert.equal(windTodayLeadKind({ ...view.rows[1], dir: "high" }), "high", "偶然の幅を超えた区分だけ高い");
assert.equal(windTodayLeadKind(view.rows[2]), "plain", "幅の中の区分は数字だけ");
assert.equal(windTodayLeadKind(view.rows[3]), "few", "300レース未満は率を出さない");
assert.equal(windTodayLeadKind({ ...view.rows[1], dir: null }), "plain", "判定できない区分は数字だけ");

console.log("OK: verify-venue-wind-today");
