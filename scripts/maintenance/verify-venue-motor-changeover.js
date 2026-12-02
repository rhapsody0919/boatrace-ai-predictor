/**
 * 新モーターへの切り替えの期間（会場が成績の表を外し告知だけを出す）を、構造の変化の疑いと取り違えないことを守る（児島 2026-11-17〜）。
 *
 * 確かめること（createParsers に偽の fetch を渡し、取得から理由までを通しで呼ぶ。ネットワーク・DB は使わない）:
 *   - 告知だけのページ（児島の 12/2 の形・唐津・丸亀の保存済みページ）は motor_changeover を返す
 *   - 表も告知も無いページは今までどおり motor_stats_table_not_found（構造の変化の疑いのまま）
 *   - 表のあるページは今までどおり行を返す（告知の語がページにあっても）
 *   - motor_changeover が閾値の日数を超えて続いても findDriftAlerts は警告にしない
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  createParsers,
  MOTOR_CHANGEOVER_REASON,
} from "../lib/venueMotorStats/scrape.js";
import {
  findDriftAlerts,
  DRIFT_ALERT_THRESHOLD_DAYS,
} from "../lib/venueMotorStats/driftHealth.js";

const FIXTURE_DIR = new URL("../lib/venueMotorStats/__fixtures__/", import.meta.url);
const fixture = (name) =>
  fs.readFileSync(new URL(`${name}.html`, FIXTURE_DIR), "utf8");

// 児島の 2026-12-02 のページの要部（表の代わりに告知だけ。見出しの流れる帯にも「新モーター」の語がある）
const KOJIMA_CHANGEOVER_HTML = `<html><body>
<ul id="marquee"><li>12月10日（木）から開催の「日本トーター杯」初日から新燃料・新モーター・新ボートの使用</li></ul>
<div class="contents" id="data"><h3>モーター＆ボート</h3>
<!-- モーター成績なし -->
<div id="data_wrap" class="con_no_dt"><p>12月10日より<br class="sp_only">新モーターを使用します。</p></div>
</div></body></html>`;

const NO_TABLE_HTML = `<html><body><div id="data"><p>メンテナンス中</p></div></body></html>`;

const TABLE_HTML = `<html><body><p>新モーターを使用します（告知が残っていても表を優先する）</p>
<table><tr><th>モーター番号</th><th>出走</th><th>優出</th><th>優勝</th><th>2連対率</th></tr>
<tr><td>12</td><td>40</td><td>2</td><td>1</td><td>45.0</td></tr></table></body></html>`;

function parsersFor(html) {
  const fetchImpl = async () => ({ ok: true, status: 200, text: async () => html });
  return createParsers(fetchImpl);
}

const venue = { venueCode: 16, name: "児島", parser: "genericTable", url: "https://example.invalid/" };

async function reasonOf(html) {
  return parsersFor(html).genericTable(venue);
}

const kojima = await reasonOf(KOJIMA_CHANGEOVER_HTML);
assert.deepEqual(kojima, { data: null, reason: MOTOR_CHANGEOVER_REASON }, "児島の告知だけのページ");

for (const name of ["karatsu", "marugame"]) {
  const r = await reasonOf(fixture(name));
  assert.equal(r.data, null, `${name} は行なし`);
  assert.equal(r.reason, MOTOR_CHANGEOVER_REASON, `${name} の保存済みページ（切り替えの期間）`);
}

const noTable = await reasonOf(NO_TABLE_HTML);
assert.equal(noTable.reason, "motor_stats_table_not_found", "表も告知も無いページは構造の変化の疑いのまま");

const withTable = await reasonOf(TABLE_HTML);
assert.equal(withTable.reason, null, "表のあるページは成功");
assert.equal(withTable.data.length, 1);
assert.equal(withTable.data[0].motorNumber, 12);
assert.equal(withTable.data[0].raceCount, 40);

const days = DRIFT_ALERT_THRESHOLD_DAYS + 7;
const alerts = findDriftAlerts({
  16: { consecutiveFailDays: days, lastReason: MOTOR_CHANGEOVER_REASON },
  15: { consecutiveFailDays: days, lastReason: "motor_stats_table_not_found" },
});
assert.deepEqual(
  alerts.map((a) => a.venueCode),
  ["15"],
  "切り替えの期間は警告にせず、表が消えたままの会場は警告にする",
);

console.log("✅ verify-venue-motor-changeover: 切り替えの期間を構造の変化と取り違えない");
