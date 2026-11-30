// オリジナル展示の過去分（段1）の判断の純関数（scripts/lib/boatcast/oritenBackfillPlan.js）が、設計 oriten-backfill.md §4・§5 のとおりに決め、作る行が 212 の CHECK を通ることを守る
// - 窓は JST 23:00〜05:30 だけ。今夜の始まりは日をまたいでも同じ 23:00。今夜の残りは 1夜の上限と1起動の上限の小さい方、数が整数でなければ throw
// - 1夜の上限の段: 上限まで取り止めも異常も無い夜が2夜で1段上げ、止めた夜は段0で、その段の一つ下までしか登らない。1起動は240秒で新しい1件を始めない
// - 応答の扱い: 429・503・ブレーカーは今夜を止める、403 は retry、200 で形が違えば起動を止める、5xx・時間切れは error
// - 台帳の行は全て同じ列。403 は3回目で failed、done は last_error が NULL
// - kb_archive_extra の行: レースの行と艇の行を分け、一周・半周ラップは oriten_lap、計測不可は艇の行なし、2025-12-03 以降は throw
// - マイグレーション 212 を流した PGlite に、作った行がそのまま入る（CHECK を通る）
// - まるごと空の日は対象24件以上の日だけ数え、2日で止める。会場ごとは対象6件以上の日が3日まるごと 403 で休ませる。5xx の起動は今回を足して3回で止める
// - 元の情報の列（db-draft §3.1 の案）は withMeta のときだけレースの行に付き、案の ALTER を当てた PGlite の CHECK を通る
// 外部接続なし
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import {
  ORITEN_BACKFILL_POLICY as P,
  buildKbExtraRows,
  classifyResponse,
  closeDay,
  closeVenueDays,
  shouldStopOnError,
  nextProgressRow,
  nextRamp,
  nightStartOf,
  nightWindow,
  pastRunDeadline,
  remainingBudget,
} from "../lib/boatcast/oritenBackfillPlan.js";
import { parseOritenText } from "../lib/boatcast/oritenParser.js";
import { HALF, THREE, UNMEASURABLE } from "./verifyData/oriten-backfill-fixtures.js";
import { RACE_FACTS_MIGRATION_SQL } from "./verifyData/race-facts-migration-files.js";

const at = (iso) => new Date(iso);
const KB_LAST_DATE = "2025-12-02"; // kbArchiveBoundary.js の KB_LAST_DATE と同じ（verify-race-facts-* が照らす）
// db-draft.md §3.1 の案と同じ（マイグレーションは人が作る。作るときはこの文と照らす）
const KB_EXTRA_META_SQL = `
ALTER TABLE public.kb_archive_extra ADD COLUMN IF NOT EXISTS source_last_modified timestamptz;
ALTER TABLE public.kb_archive_extra ADD COLUMN IF NOT EXISTS content_hash text;
ALTER TABLE public.kb_archive_extra ADD COLUMN IF NOT EXISTS parser_version text;
ALTER TABLE public.kb_archive_extra ADD CONSTRAINT kb_archive_extra_meta_race_row
  CHECK (boat_number = 0 OR (source_last_modified IS NULL AND content_hash IS NULL AND parser_version IS NULL));`;

test("窓は JST 23:00〜05:30、今夜の始まりは日をまたいでも同じ", () => {
  assert.equal(nightWindow(at("2026-11-29T13:59:00Z")).inWindow, false); // 22:59
  const late = nightWindow(at("2026-11-29T14:00:00Z")); // 23:00
  const early = nightWindow(at("2026-11-29T20:29:00Z")); // 翌 05:29
  assert.equal(late.inWindow, true);
  assert.equal(late.nightStart, "2026-11-29T14:00:00.000Z");
  assert.equal(early.nightStart, late.nightStart);
  assert.equal(early.nightId, "2026-11-29");
  assert.equal(nightWindow(at("2026-11-29T20:30:00Z")).inWindow, false); // 05:30
});

test("今夜の残り", () => {
  assert.equal(remainingBudget(0, 1000), P.perRunLimit);
  assert.equal(remainingBudget(990, 1000), 10);
  assert.equal(remainingBudget(1005, 1000), 0);
  assert.equal(remainingBudget(50000, null), P.perRunLimit);
  assert.throws(() => remainingBudget(undefined, 1000), /整数/);
  assert.equal(nightStartOf("2026-11-29"), "2026-11-29T14:00:00.000Z");
  assert.equal(nightStartOf("2026-11-29"), nightWindow(at("2026-11-29T20:00:00Z")).nightStart);
  assert.equal(pastRunDeadline(0, 239999), false);
  assert.equal(pastRunDeadline(0, 240000), true);
});

test("1夜の上限の段", () => {
  const caps = P.nightlyCaps;
  assert.deepEqual(caps, [1000, 3000, 6000, null]);
  const night = (prev, nightId, prevTried, troubled = false) => nextRamp(prev, { nightId, prevTried, troubled });
  let r = night(null, "2026-12-01", null);
  assert.deepEqual(r, { stage: 0, cleanNights: 0, nightId: "2026-12-01", stopped: false, troubled: false, ceilingStage: null });
  assert.equal(night(r, "2026-12-01", null, true).troubled, true); // 同じ夜は印を足すだけ
  r = night(r, "2026-12-02", 1000);
  assert.deepEqual([r.stage, r.cleanNights], [0, 1]);
  r = night(r, "2026-12-03", 1000);
  assert.deepEqual([r.stage, r.cleanNights], [1, 0]);
  assert.deepEqual([night(r, "2026-12-04", 2999).cleanNights, night({ ...r, troubled: true }, "2026-12-04", 3000).cleanNights], [0, 0]);
  r = night(night(r, "2026-12-04", 3000), "2026-12-05", 3000);
  assert.equal(r.stage, 2);
  r = night({ ...r, stopped: true }, "2026-12-06", 10);
  assert.deepEqual([r.stage, r.ceilingStage, r.stopped], [0, 2, false]);
  for (const d of ["07", "08", "09", "10", "11", "12"]) r = night(r, `2026-12-${d}`, 3000);
  assert.equal(r.stage, 1); // 止めた段（2）の一つ下まで
  r = { ...r, stage: 3, ceilingStage: null };
  assert.equal(night(night(r, "2026-12-13", 0), "2026-12-14", 0).stage, 3); // 最後の段は窓で取れるだけ（数を見ない）
});

test("応答の扱い", () => {
  assert.equal(classifyResponse({ status: 429 }), "stop_night");
  assert.equal(classifyResponse({ status: 503 }), "stop_night");
  assert.equal(classifyResponse({ breakerOpen: true }), "stop_night");
  assert.equal(classifyResponse({ status: 403 }), "retry");
  assert.equal(classifyResponse({ status: 200, parsedStatus: "measured" }), "done");
  assert.equal(classifyResponse({ status: 200, parsedStatus: "unmeasurable" }), "done");
  assert.equal(classifyResponse({ status: 200, parsedStatus: "unrecognized" }), "stop_run");
  assert.equal(classifyResponse({ status: 500 }), "error");
  assert.equal(classifyResponse({ timedOut: true }), "error");
});

const NOW = "2026-11-29T15:00:00.000Z";
test("台帳の行: 3回目で failed、列はそろう", () => {
  const first = nextProgressRow(null, { raceId: "2024-03-11-24-01", decision: "retry", httpStatus: 403, nowIso: NOW });
  const third = nextProgressRow({ attempts: 2 }, { raceId: "2024-03-11-24-01", decision: "retry", httpStatus: 403, nowIso: NOW });
  const done = nextProgressRow({ attempts: 1 }, { raceId: "2024-03-11-24-01", decision: "done", httpStatus: 200, nowIso: NOW });
  assert.equal(first.status, "retry");
  assert.equal(third.status, "failed");
  assert.equal(done.status, "done");
  assert.equal(done.last_error, null);
  assert.equal(first.target_date, "2024-03-11");
  assert.deepEqual(Object.keys(first), Object.keys(done));
  assert.throws(() => nextProgressRow(null, { raceId: "2024-03-11-24-01", decision: "stop_night", httpStatus: 429, nowIso: NOW }));
});

test("kb_archive_extra の行", () => {
  const three = buildKbExtraRows(parseOritenText(THREE), { raceId: "2025-06-14-24-01", fetchedAt: NOW, kbLastDate: KB_LAST_DATE });
  assert.equal(three.race.boat_number, 0);
  assert.equal(three.boats.length, 6);
  assert.ok(three.boats.every((b) => Object.keys(b).join() === Object.keys(three.boats[0]).join()));
  assert.ok(three.boats.some((b) => b.oriten_lap !== null && b.oriten_turn !== null && b.oriten_straight !== null));
  const half = buildKbExtraRows(parseOritenText(HALF), { raceId: "2025-06-14-01-01", fetchedAt: NOW, kbLastDate: KB_LAST_DATE });
  assert.ok(half.race.item_labels.includes("半周ラップ"));
  assert.ok(half.boats.some((b) => b.oriten_lap !== null));
  const un = buildKbExtraRows(parseOritenText(UNMEASURABLE), { raceId: "2025-06-14-24-02", fetchedAt: NOW, kbLastDate: KB_LAST_DATE });
  assert.equal(un.race.measure_status, 2);
  assert.equal(un.boats.length, 0);
  assert.throws(() => buildKbExtraRows(parseOritenText(THREE), { raceId: "2025-12-03-24-01", fetchedAt: NOW, kbLastDate: KB_LAST_DATE }), /kb の期間の外/);
});

let db;
before(async () => {
  db = await PGlite.create();
  await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;");
  await db.exec(`BEGIN; ${RACE_FACTS_MIGRATION_SQL}; COMMIT;`);
});

async function insert(table, rows) {
  for (const row of rows) {
    const cols = Object.keys(row);
    await db.query(
      `INSERT INTO public.${table} (${cols.join(",")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(",")})`,
      cols.map((c) => row[c]),
    );
  }
}

test("作った行は 212 の CHECK を通る", async () => {
  const three = buildKbExtraRows(parseOritenText(THREE), { raceId: "2025-06-14-24-01", fetchedAt: NOW, kbLastDate: KB_LAST_DATE });
  const un = buildKbExtraRows(parseOritenText(UNMEASURABLE), { raceId: "2025-06-14-24-02", fetchedAt: NOW, kbLastDate: KB_LAST_DATE });
  await insert("kb_archive_extra", [three.race, ...three.boats, un.race]);
  const { rows } = await db.query("SELECT count(*)::int AS n FROM public.kb_archive_extra");
  assert.equal(rows[0].n, 8);
  await db.exec(KB_EXTRA_META_SQL);
  const meta = buildKbExtraRows(parseOritenText(THREE), { raceId: "2025-06-14-24-03", fetchedAt: NOW, kbLastDate: KB_LAST_DATE, withMeta: true, lastModified: NOW });
  assert.equal(meta.race.content_hash.length, 64);
  assert.ok(meta.boats.every((b) => !("content_hash" in b)));
  await insert("kb_archive_extra", [meta.race, ...meta.boats]);
  await insert("backfill_progress", [
    nextProgressRow(null, { raceId: "2024-03-11-24-01", decision: "retry", httpStatus: 403, nowIso: NOW }),
    nextProgressRow(null, { raceId: "2026-01-05-12-03", decision: "done", httpStatus: 200, nowIso: NOW }),
  ]);
});

test("まるごと空の日と 5xx の続き", () => {
  assert.deepEqual(closeDay(0, { targets: 10, ok: 0 }), { emptyDays: 0, stop: false });
  assert.deepEqual(closeDay(0, { targets: 30, ok: 0 }), { emptyDays: 1, stop: false });
  assert.deepEqual(closeDay(1, { targets: 30, ok: 0 }), { emptyDays: 2, stop: true });
  assert.deepEqual(closeDay(1, { targets: 30, ok: 1 }), { emptyDays: 0, stop: false });
  assert.equal(shouldStopOnError(2), true);
  assert.equal(shouldStopOnError(1), false);
  assert.equal(shouldStopOnError(undefined), false);
  const v1 = closeVenueDays({ 24: 2, 23: 1 }, { 24: { targets: 12, ok: 0 }, 23: { targets: 12, ok: 3 }, 22: { targets: 2, ok: 0 } });
  assert.deepEqual(v1, { streaks: { 24: 3, 23: 0 }, paused: ["24"] });
});
