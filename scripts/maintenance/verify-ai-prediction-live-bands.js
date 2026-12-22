#!/usr/bin/env node
/**
 * /ai-prediction の公開後の実績の帯ごとの内訳（liveBands・bandRangeTexts）の振る舞いを守る。
 * alerts から帯ごとの n・hit を数える（excluded と窓の外は数えない）、艇ごとの合計が boats と合わない・alerts が無い日があれば null、
 * 範囲外の帯・艇・着は RangeError、帯の範囲の字が AI_PREDICTION_LINES から作られること、画面の注の
 * 「5号艇の低と中の差は過去の検証でも確かではない」が今の公開前の件数で成り立つこと（95%の幅が重なる）。DB・ネットワークは使わない。
 */
import assert from "node:assert/strict";
import { bandsUnsure, liveBands, liveSummary, wilson95, LIVE_MIN_DAYS, LIVE_MIN_N } from "../../src/pure/aiPredictionLive.js";
import { bandRangeTexts } from "../../src/pure/aiPredictionPage.js";
import { OUTER_ALERT_BAND_PAST } from "../../src/pure/outerAlertBands.js";

const al = (race_id, boat, band, pos, excluded = false) => ({ race_id, boat, band, pos, excluded });
const boatsOf = (alerts) =>
  Object.fromEntries([5, 6].map((boat) => {
    const mine = alerts.filter((a) => a.boat === boat && !a.excluded);
    return [String(boat), { all_n: 999, all_top3: 1, alert_n: mine.length, alert_top3: mine.filter((a) => a.pos !== null && a.pos <= 3).length }];
  }));
const day = (race_date, alerts) => ({ race_date, boats: boatsOf(alerts), alerts });

const rows = [
  day("2026-12-15", [al("a", 5, 0, 1), al("b", 5, 0, 6), al("c", 5, 2, 3), al("d", 6, 1, null), al("e", 6, 1, 2), al("f", 6, 2, 1, true)]),
  day("2026-12-14", [al("g", 5, 1, 4), al("h", 6, 0, 3)]),
];
const b = liveBands(rows);
assert.deepEqual(b[5].map((x) => [x.n, x.hit]), [[2, 1], [1, 0], [1, 1]], "5号艇: 帯ごとの n・hit（低・中・高）");
assert.deepEqual(b[6].map((x) => [x.n, x.hit]), [[1, 1], [2, 1], [0, 0]], "6号艇: excluded の行は数えない・pos が null は外れ");
assert.equal(b[6][2].ci, null, "0件の帯は幅なし");
assert.deepEqual(b[5][0].ci, wilson95(2, 1), "幅は Wilson の95%");
// 帯の合計が liveSummary の合計と一致する
const s = liveSummary(rows);
for (const boat of [5, 6]) {
  assert.equal(b[boat].reduce((x, c) => x + c.n, 0), s.boats[boat].n, `${boat}号艇: 帯の件数の合計 = 公開後の件数`);
  assert.equal(b[boat].reduce((x, c) => x + c.hit, 0), s.boats[boat].hit, `${boat}号艇: 帯の3着内の合計 = 公開後の3着内`);
}

// 窓: 新しい30行だけ（古い行の alerts は数えない）
const many = Array.from({ length: 31 }, (_, i) => day(`2026-11-${String(i + 1).padStart(2, "0")}`.replace("2026-11-31", "2026-12-01"), [al("x", 5, 0, 1)]));
assert.equal(liveBands(many)[5][0].n, 30, "窓は30日");

// 合計と合わない日・alerts の無い日は null（図を出さない）
assert.equal(liveBands([{ ...rows[0], boats: { ...rows[0].boats, 5: { ...rows[0].boats[5], alert_n: 99 } } }]), null, "boats と件数が合わない");
assert.equal(liveBands([{ ...rows[0], alerts: undefined }]), null, "alerts が無い");
assert.equal(liveBands([{ ...rows[0], alerts: [] }]), null, "alerts が空で boats の件数が残る");
assert.deepEqual(liveBands([]), { 5: [0, 1, 2].map(() => ({ n: 0, hit: 0, ci: null })), 6: [0, 1, 2].map(() => ({ n: 0, hit: 0, ci: null })) }, "0日は全部0件");

// 区分ごとの件数が足りないか: 全体と同じ線（30日かつ250件）を区分ごとに当てる
const full = (n) => ({ 5: [0, 1, 2].map(() => ({ n, hit: 0, ci: null })), 6: [0, 1, 2].map(() => ({ n, hit: 0, ci: null })) });
assert.equal(bandsUnsure(full(LIVE_MIN_N), LIVE_MIN_DAYS), false, "全区分が250件・30日なら断りは出さない");
assert.equal(bandsUnsure(full(LIVE_MIN_N - 1), LIVE_MIN_DAYS), true, "249件の区分があれば断る");
assert.equal(bandsUnsure(full(LIVE_MIN_N), LIVE_MIN_DAYS - 1), true, "29日なら断る");
const one = full(LIVE_MIN_N);
one[6][2].n = 10;
assert.equal(bandsUnsure(one, LIVE_MIN_DAYS), true, "1区分だけ少なくても断る");

// 範囲外は投げる
assert.throws(() => liveBands([day("2026-12-15", [al("a", 5, 3, 1)])]), RangeError, "帯3");
assert.throws(() => liveBands([day("2026-12-15", [al("a", 4, 0, 1)])]), RangeError, "4号艇");
assert.throws(() => liveBands([day("2026-12-15", [al("a", 5, 0, 7)])]), RangeError, "7着");

// 帯の範囲の字（線と境の定数から作る）
assert.deepEqual(bandRangeTexts(5), ["65.4〜68.8%", "68.8〜73.4%", "73.4%以上"]);
assert.deepEqual(bandRangeTexts(6), ["59.0〜62.6%", "62.6〜68.2%", "68.2%以上"]);
assert.throws(() => bandRangeTexts(4), RangeError);

// 画面の注の根拠: 5号艇の低と中は、公開前の件数でも95%の幅が重なる（重ならなくなったら注を外す）
const [low, mid] = OUTER_ALERT_BAND_PAST[5];
const cl = wilson95(low.n, low.hit);
const cm = wilson95(mid.n, mid.hit);
assert.ok(cl.hi > cm.lo && cm.hi > cl.lo, "5号艇の低と中の幅が重なる（画面の注「差は確かではありません」の根拠）");

console.log("OK: verify-ai-prediction-live-bands");
