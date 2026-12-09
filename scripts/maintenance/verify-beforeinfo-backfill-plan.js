// 直前情報の過去分（段3）の純関数（scripts/lib/beforeinfoBackfill/plan.js）が、設計 beforeinfo-backfill.md §4・§6 と db-draft §3.2 どおりに判断し行を作ることを守る
// - 403（素の 403・パスのブレーカー）は off、429・503・ホストのブレーカーは今夜を止める、5xx・時間切れは error、6艇を読めないページは retry
// - kb の行は exhibition_data の extended と同じ意味（F は正の ST と 'F'、欠場は is_absent と体重だけ、部品交換が無ければ NULL）。kb の期間の外は throw
// - db-draft §3.2 の SQL を 212（と 216 の3列）の後に流した PGlite で、作った行が入り、レースの行・別の source の艇の行に新しい列を入れると CHECK で落ちる
// - V0: 列ごとの分け（NULL が意味を持つ列は進入のある艇だけ）、比べた艇が300に届くまで合否を出さない、K との比べ、抜き取りの日
// 外部接続なし
import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { parseBeforeInfoPage } from "../lib/beforeInfoParser.js";
import * as plan from "../lib/beforeinfoBackfill/plan.js";
import { RACE_FACTS_MIGRATION_SQL } from "./verifyData/race-facts-migration-files.js";

const fixture = (name) => parseBeforeInfoPage(fs.readFileSync(new URL(`../lib/__fixtures__/beforeinfo/beforeinfo-${name}.html`, import.meta.url), "utf8"));
const PARTS_F = fixture("2026-09-20-12-01-parts-f");
const ABSENT = fixture("2026-09-16-23-12-absent");
const NOW = "2026-12-08T13:00:00.000Z";
// 216 で足した元の情報の3列（レースの行の content_hash・parser_version を入れるため。216 の CHECK は verify-oriten-meta-migration.js が見る）
const META_SQL = `ALTER TABLE public.kb_archive_extra ADD COLUMN IF NOT EXISTS source_last_modified timestamptz,
  ADD COLUMN IF NOT EXISTS content_hash text, ADD COLUMN IF NOT EXISTS parser_version text;`;
// db-draft.md §3.2 と同じ文（マイグレーションを作るときはこの文と照らす）
const DRAFT_SQL = `
ALTER TABLE public.kb_archive_extra
  ADD COLUMN IF NOT EXISTS exhibition_course smallint CHECK (exhibition_course BETWEEN 1 AND 6),
  ADD COLUMN IF NOT EXISTS exhibition_start_timing numeric(4,2) CHECK (exhibition_start_timing >= 0),
  ADD COLUMN IF NOT EXISTS exhibition_start_flag text CHECK (exhibition_start_flag IN ('F', 'L')),
  ADD COLUMN IF NOT EXISTS today_weight numeric(4,1),
  ADD COLUMN IF NOT EXISTS adjustment_weight numeric(4,1),
  ADD COLUMN IF NOT EXISTS propeller_change text,
  ADD COLUMN IF NOT EXISTS is_absent boolean,
  ADD CONSTRAINT kb_archive_extra_beforeinfo_boat_row CHECK (
    (exhibition_course IS NULL AND exhibition_start_timing IS NULL AND exhibition_start_flag IS NULL AND today_weight IS NULL
      AND adjustment_weight IS NULL AND propeller_change IS NULL AND is_absent IS NULL)
    OR (source = 'beforeinfo' AND boat_number BETWEEN 1 AND 6));`;

let db;
const insert = async (row) => {
  const cols = Object.keys(row);
  await db.query(`INSERT INTO public.kb_archive_extra (${cols.join(",")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(",")})`, cols.map((c) => row[c]));
};

before(async () => {
  db = await PGlite.create();
  await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;");
  await db.exec(`BEGIN; ${RACE_FACTS_MIGRATION_SQL}; COMMIT;`);
  await db.exec(`BEGIN; ${META_SQL}; COMMIT;`);
  await db.exec(`BEGIN; SET LOCAL lock_timeout = '10s'; ${DRAFT_SQL} COMMIT;`);
});

test("応答の扱い", () => {
  const c = plan.classifyResponse;
  assert.equal(c({ status: 403 }), "off");
  assert.equal(c({ breakerKey: "host:boatrace.jp/owpc/pc/race/beforeinfo" }), "off");
  assert.equal(c({ breakerKey: "host:boatrace.jp" }), "stop_night");
  assert.equal(c({ status: 429 }), "stop_night");
  assert.equal(c({ status: 503 }), "stop_night");
  assert.equal(c({ status: 500 }), "error");
  assert.equal(c({ timedOut: true }), "error");
  assert.equal(c({ status: 200, boats: 5 }), "retry");
  assert.equal(c({ status: 200, boats: 0 }), "no_file", "データの無いページで起動を止めない");
  assert.equal(c({ status: 200, boats: 6 }), "done");
});

test("URL と台帳の行", () => {
  assert.equal(plan.beforeinfoUrl("2019-04-01-02-09"), "https://www.boatrace.jp/owpc/pc/race/beforeinfo?rno=9&jcd=02&hd=20190401");
  assert.throws(() => plan.beforeinfoUrl("2019-04-01-2-9"));
  const r1 = plan.nextProgressRow(null, { raceId: "2019-04-01-02-09", decision: "retry", httpStatus: 200, error: "5艇", nowIso: NOW });
  assert.deepEqual([r1.source, r1.status, r1.attempts, r1.target_date, r1.last_error], ["beforeinfo", "retry", 1, "2019-04-01", "5艇"]);
  assert.equal(plan.nextProgressRow({ attempts: 2 }, { raceId: "2019-04-01-02-09", decision: "retry", httpStatus: 200, nowIso: NOW }).status, "failed");
  assert.equal(plan.nextProgressRow({ attempts: 2 }, { raceId: "2019-04-01-02-09", decision: "done", httpStatus: 200, nowIso: NOW }).status, "done");
  assert.equal(plan.nextProgressRow(null, { raceId: "2019-04-01-02-09", decision: "no_file", httpStatus: 200, nowIso: NOW }).status, "no_file");
  assert.throws(() => plan.nextProgressRow(null, { raceId: "2019-04-01-02-09", decision: "off", nowIso: NOW }));
});

test("kb の行は exhibition_data の extended と同じ意味", () => {
  const { race, boats } = plan.buildKbExtraRows(PARTS_F, { raceId: "2025-06-14-12-01", fetchedAt: NOW });
  assert.equal(race.boat_number, 0);
  assert.equal(race.content_hash, plan.computeBeforeinfoHash(PARTS_F));
  assert.equal(race.parser_version, "beforeinfo/v1", "解析の版を変えたら過去分の取り直しを判断する");
  assert.deepEqual(plan.V0_COLUMNS.map((s) => s.col), ["exhibition_time", "start_timing", "exhibition_course", "tilt", "today_weight", "adjustment_weight", "start_flag", "propeller_change", "parts_changed", "is_absent"]);
  assert.equal(plan.V0_POLICY.maxMismatches, 20);
  assert.equal(boats.length, 6);
  const b5 = boats.find((b) => b.boat_number === 5);
  assert.deepEqual([b5.exhibition_start_flag, b5.exhibition_start_timing, b5.exhibition_course, b5.parts_changed], ["F", 0.03, 5, ["電気", "キャブ"]]);
  assert.equal(boats.find((b) => b.boat_number === 1).parts_changed, null);
  const absent = plan.buildKbExtraRows(ABSENT, { raceId: "2025-06-14-23-12", fetchedAt: NOW }).boats.find((b) => b.boat_number === 1);
  assert.deepEqual([absent.is_absent, absent.today_weight, absent.exhibition_course, absent.exhibition_start_timing], [true, 55.2, null, null]);
  assert.throws(() => plan.buildKbExtraRows(PARTS_F, { raceId: "2025-12-03-12-01", fetchedAt: NOW }), /kb の期間の外/);
  assert.throws(() => plan.buildKbExtraRows({ ...PARTS_F, boats: PARTS_F.boats.slice(1) }, { raceId: "2025-06-14-12-01", fetchedAt: NOW }), /6艇/);
});

test("db-draft §3.2 の CHECK を通り、レースの行・別の source には新しい列を入れられない", async () => {
  for (const [name, raceId] of [[PARTS_F, "2025-06-14-12-01"], [ABSENT, "2025-06-14-23-12"]]) {
    const { race, boats } = plan.buildKbExtraRows(name, { raceId, fetchedAt: NOW });
    for (const row of [race, ...boats]) await insert(row);
  }
  const n = await db.query("SELECT count(*)::int AS n FROM public.kb_archive_extra WHERE source='beforeinfo'");
  assert.equal(n.rows[0].n, 14);
  const { race, boats } = plan.buildKbExtraRows(PARTS_F, { raceId: "2025-06-15-12-01", fetchedAt: NOW });
  await assert.rejects(() => insert({ ...race, is_absent: false }), /kb_archive_extra_beforeinfo_boat_row/);
  await assert.rejects(() => insert({ ...boats[0], source: "raceresult" }), /kb_archive_extra_beforeinfo_boat_row/);
  await assert.rejects(() => insert({ ...boats[0], race_id: "2025-12-03-12-01", race_date: "2025-12-03" }));
  const priv = await db.query("SELECT has_table_privilege('anon','public.kb_archive_extra','select') AS a, has_table_privilege('authenticated','public.kb_archive_extra','select') AS b");
  assert.deepEqual(priv.rows[0], { a: false, b: false }, "anon・authenticated は読めないまま");
});

test("V0 (a): 列ごとの分けと合否", () => {
  const spec = (col) => plan.V0_COLUMNS.find((s) => s.col === col);
  const boat = PARTS_F.boats.find((b) => b.boat_number === 5);
  const row = { boat_number: 5, exhibition_time: 7.11, start_timing: 0.03, start_flag: "F", exhibition_course: 5, tilt: -0.5, parts_changed: ["キャブ", "電気"], is_absent: false };
  assert.equal(plan.compareCell(spec("start_timing"), row, boat), "match");
  assert.equal(plan.compareCell(spec("parts_changed"), row, boat), "match", "集合で比べる");
  assert.equal(plan.compareCell(spec("tilt"), { ...row, tilt: 0 }, boat), "mismatch");
  assert.equal(plan.compareCell(spec("today_weight"), row, boat), "filled");
  assert.equal(plan.compareCell(spec("exhibition_time"), row, null), "lost");
  assert.equal(plan.compareCell(spec("start_flag"), { ...row, exhibition_course: null }, boat), "skip", "進入の無い保存は比べない");
  assert.equal(plan.compareCell(spec("propeller_change"), row, boat), "match", "NULL 同士は一致");
  const acc = plan.tallyStored({}, "2026-10-01-12-01", [row, { ...row, boat_number: 1, tilt: 3 }], PARTS_F);
  assert.equal(acc.races, 1);
  assert.equal(acc.cols.tilt.mismatch, 1);
  assert.ok(acc.mismatches.some((m) => m.col === "tilt" && m.boat === 1));
  assert.equal(plan.v0Verdicts(acc.cols).tilt.pass, null, "300艇に届くまで合否を出さない");
  assert.deepEqual(plan.v0Verdicts({ x: { match: 297, mismatch: 2, lost: 1 } }).x.pass, true);
  assert.deepEqual(plan.v0Verdicts({ x: { match: 296, mismatch: 3, lost: 1 } }).x.pass, false);
});

test("V0 (b): K と比べ、年ごとの見張りを数える", () => {
  const kb = PARTS_F.boats.map((b) => ({ boat_number: b.boat_number, racer_id: b.racer_id, exhibition_time: b.exhibition_time, course: b.boat_number, weight: 52, finish_raw: "1" }));
  kb[0] = { ...kb[0], racer_id: 1, finish_raw: "K1" };
  const c = plan.tallyKb({}, kb, PARTS_F, "2019");
  assert.deepEqual([c.boats, c.etMatch, c.idMatch, c.courseSame, c.kAbsent, c.kAbsentShown], [6, 6, 5, 6, 1, 1]);
  assert.deepEqual([c.years["2019"].f, c.years["2019"].courseBad, c.years["2019"].tiltOut, c.years["2019"].parts], [1, 0, 0, ["キャブ", "電気"]]);
});

test("窓・段の間隔・V0 で落ちた列は明示の NULL", () => {
  assert.equal(plan.isProfileMorning(new Date("2026-12-01T19:00:00Z")), true, "JST 12/2 04:00");
  assert.equal(plan.isProfileMorning(new Date("2026-11-08T19:00:00Z")), true, "JST 11/9");
  assert.equal(plan.isProfileMorning(new Date("2026-12-08T19:00:00Z")), false);
  assert.equal(plan.windowPolicyFor(new Date("2026-12-01T19:00:00Z")).windowEndMin, 55, "racer_profiles の朝でも 00:55 より延ばさない");
  assert.equal(plan.windowPolicyFor(new Date("2026-12-08T19:00:00Z")).windowEndMin, 55);
  assert.deepEqual([plan.V0_POLICY.perRunLimit, plan.V0_POLICY.nightlyCap], [60, 1000], "V0 は1起動60件・1夜1000件");
  const wide = { ...plan.BEFOREINFO_BACKFILL_POLICY, windowEndMin: 4 * 60 + 50 };
  assert.equal(plan.windowPolicyFor(new Date("2026-12-01T19:00:00Z"), wide).windowEndMin, 180, "窓が 03:00 を越えるなら racer_profiles の朝は 03:00 で切る");
  assert.equal(plan.windowPolicyFor(new Date("2026-12-08T19:00:00Z"), wide).windowEndMin, 4 * 60 + 50);
  assert.deepEqual([plan.intervalOf(null), plan.intervalOf({ stage: 1 }), plan.intervalOf({ stage: 2 }), plan.intervalOf({ stage: 4 })], [2000, 2000, 2000, 2000]);
  const steps = { ...plan.BEFOREINFO_BACKFILL_POLICY, intervalsMs: [6000, 4000, 3000] };
  assert.deepEqual([plan.intervalOf(null, steps), plan.intervalOf({ stage: 1 }, steps), plan.intervalOf({ stage: 2 }, steps), plan.intervalOf({ stage: 9 }, steps)], [6000, 4000, 3000, 6000], "段で間隔を引き、表の外は段0");
  const policy = { ...plan.BEFOREINFO_BACKFILL_POLICY, nullColumns: ["tilt"] };
  const boats = plan.buildKbExtraRows(PARTS_F, { raceId: "2025-06-14-12-01", fetchedAt: NOW }, policy).boats;
  assert.ok(boats.every((b) => "tilt" in b && b.tilt === null), "列を省かず NULL で書く");
});

test("V0 の抜き取りの日と均等な選び", () => {
  const a = plan.v0StoredDays();
  assert.equal(a.filter((d) => d.k === 5).length, 61);
  assert.ok(a[0].date === "2026-03-15" && a.every((d) => d.date <= "2026-11-30"));
  const b = plan.v0KbDays();
  assert.equal(b[0].date, "2019-04-11");
  assert.equal(b.at(-1).date, "2025-11-25");
  assert.deepEqual(plan.pickSpread([1, 2, 3, 4, 5], 1), [3]);
  assert.deepEqual(plan.pickSpread([1, 2, 3, 4, 5], 2), [1, 5]);
  assert.deepEqual(plan.pickSpread([1], 3), [1]);
});
