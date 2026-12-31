// 出走表の取り直し（段4）の札と距離の V0 が、過去のページと保存の値を正しく比べ、どの表にも書かないことを守る
// - 札の枠が読めないページは「札なし」にせず、比べない（unreadable に数える）
// - 「進入固定」と「安定板使用」は別々に数え、n は保存かページのどちらかに札があるレースだけ（どちらにも無いレースで一致率を薄めない）
// - 線は札が150レース・距離が300レース（届くまで合否なし）、99%
// - shadow は抜き取り（a）の後に保存済みの札のあるレースを全部（b）比べる。(a) で比べたレースは2度数えず、(b) は艇の列に足さない
// 外部接続なし（取得・DB は差し替え。札の読み取りの要求は本物の supabase-js）
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { runRacelistBackfill } from "../lib/racelistBackfill/job.js";
import { listLabeledRaceIds } from "../lib/racelistBackfill/io.js";
import * as fields from "../lib/racelistBackfill/labels.js";

const htmlOf = (name) => fs.readFileSync(new URL(`../lib/__fixtures__/raceInfo/racelist-${name}.html`, import.meta.url), "utf8");
// fixture の札と距離（解析を通した値は、下の shadow の試験が保存の値と照らす）
const readOf = (html, texts, distanceM) => fields.readRaceFields(html, { labels: texts.map((text) => ({ text })), distanceM });
const STABILIZER = htmlOf("2026-09-21-10-04-stabilizer-1200m");
const PLAIN = htmlOf("2026-06-19-02-04-l1");

test("札の枠と距離を読む。枠が無い・中身を読み切れないページは札を null", () => {
  assert.deepEqual(readOf(STABILIZER, ["安定板使用"], 1200), { labels: ["安定板使用"], distanceM: 1200 });
  assert.deepEqual(readOf(PLAIN, [], 1800), { labels: [], distanceM: 1800 });
  assert.equal(readOf(PLAIN.replace("title16_titleLabels__add2020", "renamed"), [], 1800).labels, null);
  assert.equal(readOf(STABILIZER.replace("label2 is-type1", "label9 is-type1"), [], 1200).labels, null);
});

test("進入固定と安定板使用を別に数え、距離は保存のある行だけを比べる", () => {
  let acc = {};
  acc = fields.tallyRaceFields(acc, "r1", { race_labels: ["進入固定"], race_distance_m: 1800 }, { labels: ["進入固定", "安定板使用"], distanceM: 1800 });
  acc = fields.tallyRaceFields(acc, "r2", { race_labels: ["安定板使用"], race_distance_m: 1800 }, { labels: [], distanceM: 1200 });
  acc = fields.tallyRaceFields(acc, "r3", { race_labels: [], race_distance_m: null }, { labels: [], distanceM: 1800 });
  acc = fields.tallyRaceFields(acc, "r4", { race_labels: ["進入固定"], race_distance_m: 1800 }, { labels: null, distanceM: 1800 });
  const pick = ({ match, mismatch, lost, filled, bothNull }) => [match, mismatch, lost, filled, bothNull];
  assert.deepEqual(pick(acc.cols["進入固定"]), [1, 0, 0, 0, 2]);
  assert.deepEqual(pick(acc.cols["安定板使用"]), [0, 1, 1, 0, 1]);
  assert.deepEqual(pick(acc.cols.race_distance_m), [2, 1, 0, 1, 0]);
  assert.deepEqual([acc.races, acc.unreadable, acc.mismatches.length], [4, 1, 3]);
});

test("線は札が150レース・距離が300レースで、99%", () => {
  const c = (match, mismatch) => ({ match, mismatch, lost: 0 });
  const few = fields.raceFieldVerdicts({ "進入固定": c(149, 0), race_distance_m: c(299, 0) });
  assert.deepEqual([few["進入固定"].pass, few["安定板使用"].pass, few.race_distance_m.pass], [null, null, null]);
  const enough = fields.raceFieldVerdicts({ "進入固定": c(150, 0), "安定板使用": c(147, 3), race_distance_m: c(297, 3) });
  assert.deepEqual([enough["進入固定"].pass, enough["安定板使用"].pass, enough.race_distance_m.pass], [true, false, true]);
});

test("札のあるレースの読みは札の重なりと期間で絞り、1000 行に達したら throw", async () => {
  const sent = [];
  let rows = [{ race_id: "2026-05-07-01-01" }];
  const fetch = async (url) => (sent.push(new URL(url)), new Response(JSON.stringify(rows), { status: 200, headers: { "content-type": "application/json" } }));
  const client = createClient("http://db.invalid", "test-key", { global: { fetch } });
  assert.deepEqual(await listLabeledRaceIds(client, "2026-05-07", "2026-12-30", fields.LABEL_COLUMNS), ["2026-05-07-01-01"]);
  assert.equal(sent[0].searchParams.get("race_labels"), "ov.{進入固定,安定板使用}");
  assert.deepEqual(sent[0].searchParams.getAll("race_id"), ["gte.2026-05-07", "lte.2026-12-30-99-99"]);
  rows = Array.from({ length: 1000 }, (_, i) => ({ race_id: String(i) }));
  await assert.rejects(listLabeledRaceIds(client, "2026-05-07", "2026-12-30", fields.LABEL_COLUMNS), /1000 行/);
});

// 安定板の fixture の艇の [支部, F数, L数]
const BOATS = [["静岡", 0, 0], ["東京", 1, 0], ["群馬", 0, 0], ["滋賀", 1, 0], ["佐賀", 1, 0], ["福岡", 0, 0]];
const STORED_BOATS = BOATS.map(([branch, f_count, l_count], i) => ({ boat_number: i + 1, branch, f_count, l_count }));

test("shadow は (a) の後に札のあるレースを比べ、2度数えず、どの表にも書かない", async () => {
  const sample = "2026-11-30-02-01";
  const extra = "2026-05-07-02-02";
  const urls = [];
  const written = [];
  const write = async (...a) => written.push(a);
  const io = {
    listStoredRaceIds: async () => [sample],
    listStoredRows: async () => STORED_BOATS,
    listStoredCondition: async () => ({ race_labels: ["安定板使用"], race_distance_m: 1200 }),
    listLabeledRaceIds: async () => [extra, sample],
    listLabelRows: async () => [],
    writeFill: write, upsertProgress: write, setModeOff: write,
  };
  const politeFetch = async (url) => (urls.push(url), { status: 200, text: async () => STABILIZER });
  const cursor = { v0: { phase: "a", i: 60, j: 0 } };
  const ctx = { mode: "shadow", now: () => new Date("2026-12-09T16:00:00Z"), politeFetch, client: {}, state: { cursor }, shouldStop: () => false };
  const res = await runRacelistBackfill(ctx, { io, pacer: { wait: async () => {} } });
  assert.deepEqual(urls.map((u) => new URL(u).searchParams.get("hd")), ["20261130", "20260507"]);
  assert.equal(written.length, 0);
  assert.equal(res.cursor.v0.phase, "done");
  assert.equal(res.cursor.v0.labels.cols["安定板使用"].match, 2);
  assert.equal(res.cursor.v0.a.races, 1, "(b) は艇の列に足さない");
  assert.equal(res.report.v0.verdicts["安定板使用"].pass, null);
  assert.equal(res.cursor.v0.labels.cols.race_distance_m.match, 2);
  const matched = Object.fromEntries(["branch", "f_count", "l_count"].map((col) => [col, res.cursor.v0.a.cols[col].match]));
  assert.deepEqual(matched, { branch: 6, f_count: 6, l_count: 6 }, "解析した艇の値が保存の値と一致");
});
