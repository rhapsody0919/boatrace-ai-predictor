// 結果のページの気象の取り直し（段2a）の純関数（scripts/lib/raceresultBackfill/plan.js）が、設計 weather-racelist-backfill.md §1〜§6 どおりに判断し行を作ることを守る
// - 窓は JST 03:00〜04:50 だけ、racer_profiles の朝（毎月2日ほか）は取らない。1夜は 1,000 → 窓で取れるだけ
// - 5分おきに丸2日呼んでも 03:00〜04:50 の外では取らない（段3 の 22:00〜00:55・段4 の 01:00〜03:00・本番の結果の 07:00〜00:59 と重ならない。ADR-0101 の追記 2026-12-09）
// - 403（素の 403・パスのブレーカー）は off、429・503・ホストのブレーカーは今夜を止める、5xx・時間切れは error、気象の読めないページは retry
// - 欠けの判定（行が無い・風向が無く風速が0でない・気温が無い）。風速0の無風は欠けにしない
// - 書く行は全部同じ列、風向は矢印の番号の名（17=無風は NULL）、範囲（2025-12-03〜2026-09-18）の外は throw。data-gaps M4 の SQL を流した PGlite に入り、気象の無い行は CHECK で落ちる
// - 台帳は source=raceresult、3回で failed。V0 は 2026-10〜11 を1日5レース、列ごとに比べ300レースまで合否を出さない
// 外部接続なし
import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { nextRamp, nightlyCapOf } from "../lib/boatcast/oritenBackfillPlan.js";
import * as plan from "../lib/raceresultBackfill/plan.js";

const page = (name) => fs.readFileSync(new URL(`../lib/__fixtures__/raceresult/raceresult-${name}.html`, import.meta.url), "utf8");
const DEC = plan.parseWeather(page("2025-12-11-17-01-dead-heat-1st"));
const SEP = plan.parseWeather(page("2026-09-19-05-01"));
const NONE = plan.parseWeather(page("unpublished-2026-09-25-05-01"));
const at = (jst) => new Date(`${jst}+09:00`);
const P = plan.RACERESULT_BACKFILL_POLICY;

// data-gaps/db-draft.md §3 M4（未審査の案）の表。文中に持つ（文書のパスを読まない）
const M4_SQL = `CREATE TABLE public.race_result_weather (
  race_id text PRIMARY KEY CHECK (race_id ~ '^\\d{4}-\\d{2}-\\d{2}-\\d{2}-\\d{2}$'),
  race_date date NOT NULL, weather text, wind_direction text, wind_speed numeric(4,1), wave_height smallint,
  temperature numeric(4,1), water_temperature numeric(4,1), fetched_at timestamptz NOT NULL DEFAULT now(),
  CHECK (left(race_id, 10) = to_char(race_date, 'YYYY-MM-DD')),
  CHECK (num_nonnulls(weather, wind_direction, wind_speed, wave_height, temperature, water_temperature) > 0));`;
let db;
before(async () => {
  db = new PGlite();
  await db.exec(M4_SQL);
});
const insert = (row) => {
  const cols = Object.keys(row);
  return db.query(`INSERT INTO public.race_result_weather (${cols.join(",")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(",")})`, cols.map((c) => row[c]));
};

test("窓は JST 03:00〜04:50、racer_profiles の朝は取らない、1夜は 1,000 → 窓で取れるだけ", () => {
  for (const t of ["2026-12-10T02:59:00", "2026-12-10T04:50:00", "2026-12-10T23:00:00", "2026-12-02T03:30:00", "2026-11-16T04:00:00"]) {
    assert.equal(plan.windowOf(at(t)).inWindow, false, t);
  }
  assert.deepEqual(plan.windowOf(at("2026-12-10T03:00:00")), { inWindow: true, nightId: "2026-12-10", nightStart: "2026-12-09T18:00:00.000Z" });
  assert.equal(plan.windowOf(at("2026-12-10T04:45:00")).inWindow, true);
  let r = null;
  const caps = [];
  for (let d = 1; d <= 4; d++) {
    r = nextRamp(r, { nightId: `2026-12-0${d}`, prevTried: r ? 1000 : null, troubled: false }, P);
    caps.push(nightlyCapOf(r, P));
  }
  assert.deepEqual(caps, [1000, 1000, null, null]);
  assert.deepEqual([plan.intervalOf(null), plan.intervalOf({ stage: 1 }), plan.intervalOf({ stage: 1 }, { ...P, intervalsMs: [5000, 3000] })], [2000, 2000, 3000]);
});

test("5分おきに2日呼んでも 03:00〜04:50 の外では取らない", () => {
  for (const day of ["2026-12-09", "2026-11-12"]) {
    let inside = 0;
    for (let i = 0; i < 576; i++) {
      const now = new Date(Date.parse(`${day}T00:00:00+09:00`) + i * 300000);
      const j = new Date(now.getTime() + 9 * 3600000);
      const m = j.getUTCHours() * 60 + j.getUTCMinutes();
      const on = plan.windowOf(now).inWindow;
      assert.equal(on, m >= 180 && m < 290, now.toISOString());
      inside += on ? 1 : 0;
    }
    assert.equal(inside, 44, `${day} は 03:00〜04:45 の22本×2日`);
  }
});

test("応答の扱いと URL", () => {
  assert.equal(plan.classifyResponse({ breakerKey: "host:boatrace.jp/owpc/pc/race/raceresult" }), "off");
  assert.equal(plan.classifyResponse({ breakerKey: "host:boatrace.jp" }), "stop_night");
  assert.equal(plan.classifyResponse({ status: 403 }), "off");
  assert.equal(plan.classifyResponse({ status: 429 }), "stop_night");
  assert.equal(plan.classifyResponse({ status: 503 }), "stop_night");
  assert.equal(plan.classifyResponse({ status: 502 }), "error");
  assert.equal(plan.classifyResponse({ status: null, timedOut: true }), "error");
  assert.equal(plan.classifyResponse({ status: 200, conditions: DEC }), "done");
  assert.equal(plan.classifyResponse({ status: 200, conditions: NONE }), "retry");
  assert.equal(plan.raceresultUrl("2025-12-11-17-01"), "https://www.boatrace.jp/owpc/pc/race/raceresult?rno=1&jcd=17&hd=20251211");
  assert.throws(() => plan.raceresultUrl("2025-12-11-17"), /形式/);
});

test("欠けの判定（風速0の無風は欠けにしない）", () => {
  assert.equal(plan.needsWeather(null), true, "行が無い");
  assert.equal(plan.needsWeather({ wind_direction: null, wind_speed: 3, temperature: 10 }), true);
  assert.equal(plan.needsWeather({ wind_direction: null, wind_speed: null, temperature: 10 }), true);
  assert.equal(plan.needsWeather({ wind_direction: null, wind_speed: 0, temperature: 10 }), false, "無風");
  assert.equal(plan.needsWeather({ wind_direction: null, wind_speed: "0.0", temperature: 10 }), false, "numeric の文字");
  assert.equal(plan.needsWeather({ wind_direction: "北", wind_speed: 3, temperature: null }), true, "気温が無い");
  assert.equal(plan.needsWeather({ wind_direction: "北", wind_speed: 3, temperature: 10 }), false);
});

test("書く行は同じ列、風向は矢印の番号の名、範囲の外は throw、M4 に入り気象の無い行は CHECK で落ちる", async () => {
  const fetchedAt = "2026-12-10T18:30:00.000Z";
  const dec = plan.buildWeatherRow("2025-12-11-17-01", DEC, fetchedAt);
  assert.deepEqual(dec, { race_id: "2025-12-11-17-01", race_date: "2025-12-11", weather: "晴", wind_direction: "南東", wind_speed: 1, wave_height: 2, temperature: 9, water_temperature: 14, fetched_at: fetchedAt });
  const calm = plan.buildWeatherRow("2026-09-18-05-01", { ...SEP, windDirection: 17, windVelocity: 0 }, fetchedAt);
  assert.deepEqual([calm.wind_direction, calm.wind_speed], [null, 0]);
  assert.equal(Object.keys(calm).sort().join(","), Object.keys(dec).sort().join(","));
  assert.throws(() => plan.buildWeatherRow("2026-09-19-05-01", SEP, fetchedAt), /範囲の外/);
  assert.throws(() => plan.buildWeatherRow("2025-12-02-05-01", SEP, fetchedAt), /範囲の外/);
  assert.throws(() => plan.buildWeatherRow("2025-12-11-17-02", NONE, fetchedAt), /読めていません/);
  await insert(dec);
  await insert(calm);
  const got = await db.query("SELECT race_id, wind_direction, temperature::float AS t FROM public.race_result_weather ORDER BY race_id");
  assert.deepEqual(got.rows, [{ race_id: "2025-12-11-17-01", wind_direction: "南東", t: 9 }, { race_id: "2026-09-18-05-01", wind_direction: null, t: 24 }]);
  await assert.rejects(insert({ race_id: "2025-12-12-01-01", race_date: "2025-12-12", fetched_at: fetchedAt }), /check/i);
  await assert.rejects(insert({ ...dec, race_id: "2025-12-12-17-01" }), /check/i, "race_id と日付のずれ");
});

test("台帳は source=raceresult、3回目の retry で failed", () => {
  const nowIso = "2026-12-10T18:30:00.000Z";
  const d = plan.nextProgressRow(null, { raceId: "2025-12-11-17-01", decision: "done", httpStatus: 200, nowIso });
  assert.deepEqual([d.source, d.target_date, d.status, d.last_error], ["raceresult", "2025-12-11", "done", null]);
  assert.equal(plan.nextProgressRow({ attempts: 2 }, { raceId: "2025-12-11-17-01", decision: "retry", httpStatus: 200, nowIso }).status, "failed");
  assert.throws(() => plan.nextProgressRow(null, { raceId: "2025-12-11-17-01", decision: "off", httpStatus: 403, nowIso }), /台帳に書かない/);
});

test("V0: 抜き取りの日、列ごとの比べ、300レースまで合否を出さない", () => {
  const days = plan.v0Days();
  assert.deepEqual([days.length, days[0].date, days.at(-1).date, days[0].k], [61, "2026-10-01", "2026-11-30", 5]);
  const stored = { weather: "曇り", wind_direction: "北", wind_speed: 1, wave_height: 2, temperature: 24, water_temperature: 22 };
  let acc = {};
  for (let i = 0; i < 300; i++) acc = plan.tallyV0(acc, `2026-10-01-05-${i}`, stored, SEP);
  const v = plan.v0WeatherVerdicts(acc.cols);
  assert.deepEqual([v.wind_direction.pass, v.temperature.pass, v.water_temperature.pass, v.water_temperature.rate], [true, true, false, 0]);
  assert.equal(acc.mismatches.length, 20);
  assert.equal(plan.v0WeatherVerdicts(plan.tallyV0({}, "r", stored, SEP).cols).weather.pass, null);
  assert.equal(plan.tallyV0({}, "r", null, NONE).cols.weather.bothNull, 1, "行も値も無い");
  assert.equal(plan.tallyV0({}, "r", stored, NONE).cols.weather.lost, 1, "ページが読めない");
});
