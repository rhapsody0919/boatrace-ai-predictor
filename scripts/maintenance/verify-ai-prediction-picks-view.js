#!/usr/bin/env node
/**
 * /ai-prediction の「当たった割合」の表（src/pure/aiPredictionPicksView.js）の行と「つまり、〜」の1文が、数字の言える範囲を超えないことを守る。
 * DB・ネットワークは使わない（純粋関数を直に呼ぶ）。
 *
 * 確かめること:
 *   - 行: 本命の1着・2着以内・3着以内、見込み最大の2連単1組・3連単1通りの件数と母数（picks の日ごとの件数を足した値）
 *   - 比べる相手: 本命は1号艇を選び続けた場合、2連単・3連単は当てずっぽう（1/30・1/120）と固定の組
 *   - 「つまり」: 95%の幅が重なれば「同じくらい」、離れれば「上回る・下回る」。30レース未満は「良し悪しは言えません」、0回は「一度も当たっていません」
 *   - 形の違う行・picks が NULL の行は飛ばす。使える行が無ければ null。母数の少ない日を small に、版が複数なら versions に出す
 */
import assert from "node:assert/strict";
import { TRIFECTA_ORDER } from "../../src/pure/outerAlertTrifecta.js";
import { picksOfDay } from "../../src/pure/aiTabPicks.js";
import { compareTo, freq, pctOf, picksView, tsumari } from "../../src/pure/aiPredictionPicksView.js";

// 頻度の言い方: 0.95以上はほぼ毎回（保証に読めない）、0.1以上は10回のうちN回、未満はN回に1回（粗く丸める）
assert.equal(freq(0.99), "ほぼ毎回");
assert.equal(freq(0.95), "ほぼ毎回");
assert.equal(freq(0.72), "10回のうち7回くらい");
assert.equal(freq(0.46), "10回のうち5回くらい");
assert.equal(freq(0.4), "10回のうち4回くらい");
assert.equal(freq(0.09), "11回に1回くらい");
assert.equal(freq(0.033), "30回に1回くらい");
assert.equal(freq(1 / 120), "120回に1回くらい");
assert.equal(freq(0.0088), "110回に1回くらい", "3桁の精度を言わない（10刻み）");
assert.equal(pctOf(0.0159), "1.6%");
assert.equal(pctOf(0.34), "34%");

// 比べる相手との差: 幅が重なれば同じくらい、離れれば上下
assert.equal(compareTo(1000, 500, null, 340), "above", "50% と 34% は 1000 レースなら離れる");
assert.equal(compareTo(1000, 340, null, 500), "below");
assert.equal(compareTo(100, 36, null, 33), "same", "36% と 33% は 100 レースでは重なる");
assert.equal(compareTo(1000, 100, 1 / 30), "above", "でたらめ 1/30 を 10% が上回る");
assert.equal(compareTo(60, 2, 1 / 30), "same");

// つまり: 件数が足りない・0回・差ははっきりしない・複数の相手
const same = { subject: "x{freq}", n: 100, hit: 50, versus: [{ label: "y", rel: "same" }] };
assert.match(tsumari({ ...same, n: 29, hit: 10 }), /まだ件数が少なく、良し悪しは言えません/);
assert.match(tsumari({ ...same, hit: 0 }), /一度も当たっていません/);
assert.equal(
  tsumari({ subject: "本命は{freq}1着に来ていて", n: 100, hit: 50, versus: [{ label: "1号艇を選び続けた場合", rel: "same" }] }),
  "つまり、本命は10回のうち5回くらい1着に来ていて、1号艇を選び続けた場合との差ははっきりしません。",
);
assert.equal(
  tsumari({ subject: "a{freq}", n: 100, hit: 8, versus: [{ label: "A", rel: "above" }, { label: "B", rel: "below" }] }),
  "つまり、a13回に1回くらい、Aを上回っていて、Bを下回っています。",
);
assert.doesNotMatch(tsumari(same), /同じくらい/, "差が無いとは言わない");

// 表: 同じ1レース × 日（本命は同点で1号艇が1着、2連単・3連単も同値なので辞書順の1-2・1-2-3が見込み1位）
const flat = {
  p_win: [0.4, 0.2, 0.1, 0.1, 0.1, 0.1],
  p_top2: [0.5, 0.4, 0.3, 0.3, 0.3, 0.3],
  p_top3: [0.6, 0.5, 0.5, 0.4, 0.4, 0.4],
  p_trifecta: TRIFECTA_ORDER.map(() => 1 / 120),
  model_version: "m1",
};
const day = (races, extra = {}) => picksOfDay(Array.from({ length: races }, () => ({ finishOrder: [1, 2, 3, 4, 5, 6], prediction: { ...flat, ...extra } })));
const rows = [
  { race_date: "2026-12-10", picks: day(21) },
  { race_date: "2026-12-11", picks: day(150, { model_version: "m2" }) },
  { race_date: "2026-12-12", picks: null },
  { race_date: "2026-12-13", picks: { v: 0 } },
];
const view = picksView(rows);
assert.equal(view.from, "2026-12-10");
assert.equal(view.to, "2026-12-11");
assert.equal(view.days, 2);
assert.equal(view.n, 171);
assert.deepEqual(view.small, [{ date: "2026-12-10", n: 21 }]);
assert.deepEqual(view.versions, { m1: 21, m2: 150 });
assert.deepEqual(view.rows.map((r) => r.key), ["fav-win", "fav-top2", "fav-top3", "exacta", "trifecta"]);
const fav = view.rows[0];
assert.equal(fav.hit, 171, "本命（同点は1号艇）が全レースで1着");
assert.equal(fav.versus[0].hit, 171, "1号艇を選び続けた場合も同じ");
assert.match(fav.text, /1号艇を選び続けた場合との差ははっきりしません/);
assert.equal(fav.grey, false);
const exacta = view.rows[3];
assert.equal(exacta.hit, 171, "同値は辞書順で 1-2 が1位、実際も 1-2");
assert.equal(exacta.versus[0].rate, 1 / 30);
assert.equal(exacta.versus[1].hit, 171);
assert.match(exacta.text, /^つまり、AIの見込み最大の2連単はほぼ毎回当たっていて、無作為に選んだ場合（30回に1回くらい）を上回っていて、1-2を選び続けた場合との差ははっきりしません。$/);
assert.match(view.rows[4].text, /無作為に選んだ場合（120回に1回くらい）/);
assert.equal(exacta.versus[0].label, "無作為に選んだ場合（30組から1つ）");
assert.equal(exacta.label, "AIの見込み最大の2連単1組");
for (const r of view.rows) assert.match(r.text, /^つまり、/);

// 30レース未満なら灰色・言えません
const few = picksView([{ race_date: "2026-12-10", picks: day(20) }]);
assert.equal(few.rows[0].grey, true);
assert.match(few.rows[0].text, /良し悪しは言えません/);

// 使える行が無ければ null
assert.equal(picksView([{ race_date: "2026-12-09", picks: null }]), null);
assert.equal(picksView([]), null);

console.log("verify-ai-prediction-picks-view: すべて通った");
