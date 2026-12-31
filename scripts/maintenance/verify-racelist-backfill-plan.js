// 出走表の取り直し（段4）の純関数（scripts/lib/racelistBackfill/plan.js）が、設計 weather-racelist-backfill.md §3〜§6 どおりに判断し行を作ることを守る
// - 窓は JST 01:00〜03:00 だけ（日をまたがない。23:00・00:59・03:00 は外）、1夜は 1,000 → 3,000 で据え置き
// - 段3（beforeinfo、22:00〜00:55。racer_profiles の朝を含む）と同じ時刻に窓の中にならない（ADR-0101 の追記 2026-12-09、決定4の1分の目安60）
// - 403（素の 403・パスのブレーカー）は off、429・503・ホストのブレーカーは今夜を止める、5xx・時間切れは error、6艇を読めないページは retry
// - 書く行は欠けのある艇だけ、全行が同じ列（race_id・boat_number・支部・F数・L数。体重は V0 で落ちたので列ごと外す）、既存の値はページと違っても持ち回る、V0 で落ちた列は書かない
// - 欠けがあるのにページから1つも埋まらない・艇が合わないは retry（黙って done にしない）。台帳は source=racelist、3回で failed
// - V0: 2026-10〜11 を1日5レース、取り直しの4列だけが合否、F数がページで増えた艇は fUp に分ける
// - 取り直しが読む出走表の解析（raceListParser.js）の形: fixture の全項目（節の情報・締切12・艇の値・欠場）
// - 体重を書かない・通っていない列を書かない根拠: ADR-0101 の追記 2026-12-09「V0 に通った列だけ」、設計 §5「落ちた列は書かない」、2026-12-31 の V0（体重 98.6% < 99%）
// - 保存済みの値（0 を含む）は上書きしない。支部は出身地で埋めない
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseRaceListPage } from "../lib/raceListParser.js";
import { nextRamp, nightlyCapOf, nightStartOf, nightWindow } from "../lib/boatcast/oritenBackfillPlan.js";
import { windowPolicyFor } from "../lib/beforeinfoBackfill/plan.js";
import * as plan from "../lib/racelistBackfill/plan.js";

const pageOf = (name) => parseRaceListPage(fs.readFileSync(new URL(`../lib/__fixtures__/raceInfo/racelist-${name}.html`, import.meta.url), "utf8"));
const entriesOf = (name) => pageOf(name).entries;
const L1 = entriesOf("2026-06-19-02-04-l1");
const ABSENT = entriesOf("2026-09-16-23-12-absent");
const at = (jst) => new Date(`${jst}+09:00`);
const P = plan.RACELIST_BACKFILL_POLICY;

test("窓は JST 01:00〜03:00 だけ、夜の始まりは段1の nightStartOf と同じ", () => {
  for (const t of ["2026-12-10T23:00:00", "2026-12-10T00:59:00", "2026-12-10T03:00:00", "2026-12-10T12:00:00"]) {
    assert.equal(plan.sameDayWindow(at(t)).inWindow, false, t);
  }
  const w = plan.sameDayWindow(at("2026-12-10T01:00:00"));
  assert.deepEqual(w, { inWindow: true, nightId: "2026-12-10", nightStart: "2026-12-09T16:00:00.000Z" });
  assert.equal(plan.sameDayWindow(at("2026-12-10T02:59:00")).nightId, "2026-12-10");
  assert.equal(nightStartOf("2026-12-10", P), w.nightStart);
  assert.throws(() => plan.sameDayWindow(at("2026-12-10T01:00:00"), { ...P, windowStartMin: 22 * 60 }), /日をまたがない/);
});

test("段3（beforeinfo）と同じ時刻に窓の中にならない（5分おきに2日、racer_profiles の朝を含む）", () => {
  for (const day of ["2026-12-09", "2026-12-01", "2026-11-08"]) {
    for (let i = 0; i < 576; i++) {
      const now = new Date(Date.parse(`${day}T00:00:00+09:00`) + i * 300000);
      const both = nightWindow(now, windowPolicyFor(now)).inWindow && plan.sameDayWindow(now).inWindow;
      assert.equal(both, false, now.toISOString());
    }
  }
  assert.equal(nightWindow(at("2026-12-10T00:50:00"), windowPolicyFor(at("2026-12-10T00:50:00"))).inWindow, true, "段3 は 00:50 に取る");
  assert.equal(nightWindow(at("2026-12-10T00:55:00"), windowPolicyFor(at("2026-12-10T00:55:00"))).inWindow, false, "段3 は 00:55 から取らない");
});

test("1夜は 1,000 → 3,000 で据え置き、間隔は2秒", () => {
  let r = null;
  const caps = [];
  for (let d = 1; d <= 8; d++) {
    r = nextRamp(r, { nightId: `2026-12-0${d}`, prevTried: r ? nightlyCapOf(r, P) : null, troubled: false }, P);
    caps.push(nightlyCapOf(r, P));
  }
  assert.deepEqual(caps, [1000, 1000, 3000, 3000, 3000, 3000, 3000, 3000]);
  assert.deepEqual([plan.intervalOf(null), plan.intervalOf({ stage: 1 })], [2000, 2000]);
  const steps = { ...P, intervalsMs: [5000, 3000] };
  assert.deepEqual([plan.intervalOf(null, steps), plan.intervalOf({ stage: 1 }, steps), plan.intervalOf({ stage: 7 }, steps)], [5000, 3000, 5000]);
});

test("応答の扱いと URL", () => {
  const key = "host:boatrace.jp/owpc/pc/race/racelist";
  assert.equal(plan.classifyResponse({ breakerKey: key }), "off");
  assert.equal(plan.classifyResponse({ breakerKey: "host:boatrace.jp" }), "stop_night");
  assert.equal(plan.classifyResponse({ status: 403 }), "off");
  assert.equal(plan.classifyResponse({ status: 429 }), "stop_night");
  assert.equal(plan.classifyResponse({ status: 503 }), "stop_night");
  assert.equal(plan.classifyResponse({ status: 500 }), "error");
  assert.equal(plan.classifyResponse({ status: null, timedOut: true }), "error");
  assert.equal(plan.classifyResponse({ status: 200, entries: 6 }), "parsed");
  assert.equal(plan.classifyResponse({ status: 200, entries: 0 }), "retry");
  assert.equal(plan.classifyResponse({ status: 200, entries: 5 }), "retry");
  assert.equal(plan.racelistUrl("2026-06-19-02-04"), "https://www.boatrace.jp/owpc/pc/race/racelist?rno=4&jcd=02&hd=20260619");
});

const RID = "2026-06-19-02-04";
const existing = (over = {}) => L1.map((e) => ({ race_id: RID, boat_number: e.boat_number, weight_kg: null, branch: null, f_count: null, l_count: null, ...(over[e.boat_number] ?? {}) }));

test("書く行は欠けのある艇だけ・列は固定・既存の値は持ち回る", () => {
  const ex = existing({ 1: { weight_kg: 49.0, branch: "三重", f_count: 1, l_count: 0 }, 2: { branch: "愛知" }, 6: { f_count: 0, l_count: 2 } });
  const out = plan.buildFixedFillRows(ex, L1);
  assert.equal(out.needed, 5);
  assert.equal(out.rows.length, 5);
  assert.ok(out.rows.every((r) => Object.keys(r).sort().join(",") === "boat_number,branch,f_count,l_count,race_id"));
  const b2 = out.rows.find((r) => r.boat_number === 2);
  assert.deepEqual(b2, { race_id: RID, boat_number: 2, branch: "愛知", f_count: 0, l_count: 0 }, "既存の支部はページ（静岡）と違っても持ち回る");
  assert.deepEqual(out.rows.find((r) => r.boat_number === 5), { race_id: RID, boat_number: 5, branch: "埼玉", f_count: 0, l_count: 1 });
  assert.deepEqual(out.rows.find((r) => r.boat_number === 6), { race_id: RID, boat_number: 6, branch: "三重", f_count: 0, l_count: 2 }, "保存済みの F数 0・L数 2 はページ（1・0）と違っても残る");
  // 2号艇は F数・L数の2、3〜5号艇は3列ずつの9、6号艇は F数・L数が保存済みなので支部の1
  assert.equal(out.filledCells, 12);
  assert.equal(plan.fillDecision(out), "done");
});

test("支部はページの支部だけで埋め、出身地では埋めない", () => {
  const moved = L1.map((e) => ({ ...e, hometown: "東京" }));
  const filled = plan.buildFixedFillRows(existing(), moved);
  assert.deepEqual(filled.rows.map((r) => r.branch), ["三重", "静岡", "岡山", "山口", "埼玉", "三重"]);
  const noBranch = plan.buildFixedFillRows(existing(), moved.map((e) => ({ ...e, branch: null })));
  assert.deepEqual(noBranch.rows.map((r) => r.branch), [null, null, null, null, null, null]);
});

test("V0 で落ちた列は書かず、列の集合からも外す", () => {
  const out = plan.buildFixedFillRows(existing(), L1, { ...P, nullColumns: ["weight_kg"] });
  assert.ok(out.rows.every((r) => !("weight_kg" in r) && Object.keys(r).length === 5));
  assert.equal(out.filledCells, 18);
});

test("欠けが無ければ書かずに done、埋まらない・艇が合わないは retry", () => {
  const full = L1.map((e) => ({ race_id: RID, boat_number: e.boat_number, weight_kg: 50, branch: "x", f_count: 0, l_count: 0 }));
  const none = plan.buildFixedFillRows(full, L1);
  assert.deepEqual([none.rows.length, none.needed, plan.fillDecision(none)], [0, 0, "done"]);
  const blank = L1.map((e) => ({ boat_number: e.boat_number, weight_kg: null, branch: null, f_count: null, l_count: null }));
  const empty = plan.buildFixedFillRows(existing(), blank);
  assert.deepEqual([empty.filledCells, plan.fillDecision(empty)], [0, "retry"]);
  const five = plan.buildFixedFillRows(existing(), L1.slice(0, 5));
  assert.deepEqual([five.unmatched, plan.fillDecision(five)], [[6], "retry"]);
});

test("台帳は source=racelist、3回目の retry で failed", () => {
  const nowIso = "2026-12-10T16:30:00.000Z";
  const done = plan.nextProgressRow(null, { raceId: RID, decision: "done", httpStatus: 200, nowIso });
  assert.deepEqual([done.source, done.unit_id, done.target_date, done.status, done.attempts, done.last_error], ["racelist", RID, "2026-06-19", "done", 1, null]);
  const r2 = plan.nextProgressRow({ attempts: 1 }, { raceId: RID, decision: "retry", httpStatus: 200, error: "埋まらない", nowIso });
  const r3 = plan.nextProgressRow({ attempts: 2 }, { raceId: RID, decision: "retry", httpStatus: 200, nowIso });
  assert.deepEqual([r2.status, r2.last_error, r3.status, r3.last_error], ["retry", "埋まらない", "failed", "HTTP 200"]);
  assert.throws(() => plan.nextProgressRow(null, { raceId: RID, decision: "error", httpStatus: 500, nowIso }), /台帳に書かない/);
});

test("V0: 抜き取りの日、取り直しの4列だけが合否、F数の増えは fUp", () => {
  const days = plan.v0Days();
  assert.deepEqual([days.length, days[0], days.at(-1)], [61, { date: "2026-10-01", k: 5 }, { date: "2026-11-30", k: 5 }]);
  const stored = ABSENT.map((e) => ({ boat_number: e.boat_number, weight_kg: e.weight_kg, branch: e.branch, f_count: e.f_count, l_count: e.l_count, win_rate: e.win_rate, motor_number: e.motor_number }));
  stored[1] = { ...stored[1], f_count: 0, win_rate: 7.0 };
  let acc = {};
  for (let i = 0; i < 50; i++) acc = plan.tallyV0(acc, `2026-09-16-23-${i}`, stored, ABSENT);
  assert.equal(acc.fUp, 50);
  assert.deepEqual(acc.cols.f_count, { match: 250, mismatch: 50, filled: 0, lost: 0, bothNull: 0, skip: 0 });
  assert.equal(acc.mismatches.length, 20);
  const v = plan.v0FillVerdicts(acc.cols);
  assert.deepEqual(Object.keys(v).sort(), ["branch", "f_count", "l_count", "weight_kg"]);
  assert.deepEqual([v.weight_kg.pass, v.f_count.pass, v.f_count.n], [true, false, 300]);
  assert.equal(plan.v0FillVerdicts(plan.tallyV0({}, "r", stored, ABSENT).cols).weight_kg.pass, null, "300艇に届くまで合否を出さない");
  assert.equal(acc.cols.win_rate.mismatch, 50);
});

test("取り直しが読む出走表の解析の形（fixture の全項目）", () => {
  const p = pageOf("2026-06-19-02-04-l1");
  assert.equal(p.parser_version, "racelist/v1");
  assert.deepEqual(p.meta, { gradeClass: "is-ippan", raceGrade: "ippan", raceTitle: "ヴィーナスシリーズ第６戦戸田中央メディックス埼玉杯", raceStage: "予選", seriesDay: 2, isFinalDay: false, totalDays: 6, seriesDayTabsFound: true, distanceM: 1800, labels: [] });
  assert.deepEqual([p.deadlines.length, p.anomalies], [12, []]);
  assert.deepEqual(p.entries[0], {
    boat_number: 1, is_absent: false, racer_id: 4548, player_name: "篠木　亜衣花", grade: "B2", branch: "三重", hometown: "三重", age: 38, weight_kg: 50.1,
    f_count: 1, l_count: 0, avg_st: 0.24, win_rate: 2.96, global_2rate: 6.25, global_3rate: 14.58, local_win_rate: 0, local_2rate: 0, local_3rate: 0,
    motor_number: 7, motor_2rate: 30.69, motor_3rate: 46.03, boat_number_id: 36, boat_2rate: 37.78, boat_3rate: 61.11,
  });
  assert.deepEqual(L1.map((e) => [e.weight_kg, e.branch, e.f_count, e.l_count]), [[50.1, "三重", 1, 0], [49.8, "静岡", 0, 0], [47.6, "岡山", 0, 0], [47, "山口", 0, 0], [47.1, "埼玉", 0, 1], [44, "三重", 1, 0]]);
  assert.deepEqual(ABSENT.map((e) => e.is_absent), [true, false, false, false, false, false]);
});
