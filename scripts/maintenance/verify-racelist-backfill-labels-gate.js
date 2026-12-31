// 出走表の取り直し（段4）の安定板使用の関門が、保存の欠けの期間を外して数え、札なしの対照に余計な札があれば live を止めることを守る
// - 欠けの期間（2026-09-21〜12-28）のページだけの札は合否に使わない。期間の外は1件で落ちる
// - 保存の札がページに残る率が99%未満なら落ちる。札のあるレース150・12/29 以降の対照300に届くまで合否なし
// - (c) は 12/29 以降の札の無いレースと、欠けの前の安定板のあった会場・日の札の無いレース。安定板だけに数える
// - 根拠: ADR-0101 の追記 2026-12-31、race_labels の列は 09-21 から、直前情報の札が本番に出たのは 12-28 11:48（#5632）
// 外部接続なし（取得・DB は差し替え。読み取りの要求は本物の supabase-js）
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { runRacelistBackfill } from "../lib/racelistBackfill/job.js";
import { listLabelRows } from "../lib/racelistBackfill/io.js";
import * as fields from "../lib/racelistBackfill/labels.js";

const COL = "安定板使用";
const ON = { labels: [COL], distanceM: 1800 };
const OFF = { labels: [], distanceM: 1800 };
const stored = (labels, extra = {}) => ({ race_labels: labels, race_distance_m: 1800, ...extra });
const many = (n, date, was, now, acc = {}) => {
  for (let i = 0; i < n; i++) acc = fields.tallyRaceFields(acc, `${date}-02-${i}`, stored(was ? [COL] : []), now ? ON : OFF);
  return acc;
};
// 保存の札 165（欠けの前 111・後 54）と、12/29 の対照 374
const base = () => many(374, "2026-12-29", false, false, many(54, "2026-12-29", true, true, many(111, "2026-06-01", true, true)));
const verdict = (acc) => fields.stabilizerVerdict(acc.stabilizer).pass;
const gate = (stabilizer, phase = "done") => {
  const ok = { match: 300, mismatch: 0, lost: 0 };
  return fields.raceFieldGate({ phase, labels: { cols: { "進入固定": ok, race_distance_m: ok }, stabilizer } });
};

test("欠けの期間のページだけの札は、30件でも通る（端の 09-21 と 12-28 も）", () => {
  const acc = many(1, "2026-12-28", false, true, many(1, "2026-09-21", false, true, many(30, "2026-10-01", false, true, base())));
  assert.deepEqual([verdict(acc), acc.stabilizer.gapPageOnly, gate(acc.stabilizer)], [true, 32, { failed: [], pending: [] }]);
});

test("欠けの期間の外の余計な札は1件で落ちる", () => {
  for (const date of ["2026-09-20", "2026-12-29"]) {
    const acc = many(1, date, false, true, base());
    assert.deepEqual([verdict(acc), gate(acc.stabilizer).failed], [false, [COL]], date);
  }
});

test("保存の札の残る率が99%未満なら落ち、札のあるレース・対照が足りなければ合否なし。V0 が終わるまで合否なし", () => {
  assert.equal(verdict(many(1, "2026-06-01", true, false, base())), true);
  const lost = many(1, "2026-10-01", true, false, many(1, "2026-06-01", true, false, base()));
  assert.deepEqual([verdict(lost), lost.stabilizer.lostBefore, lost.stabilizer.lostAfter], [false, 1, 1]);
  assert.equal(verdict(many(374, "2026-12-29", false, false, many(149, "2026-06-01", true, true))), null);
  assert.equal(verdict(many(299, "2026-12-29", false, false, many(165, "2026-06-01", true, true))), null);
  assert.deepEqual(gate(base().stabilizer, "c"), { failed: [], pending: ["進入固定", COL, "race_distance_m"] });
});

test("控えは種類ごとに持ち、欠けの期間の物に風と波を添える。距離は1800m以外を別に数える", () => {
  let acc = many(25, "2026-12-29", false, true);
  acc = fields.tallyRaceFields(acc, "2026-10-01-02-1", stored([], { wind_speed: 6, wave_height: 5 }), ON);
  acc = fields.tallyRaceFields(acc, "2026-10-01-02-2", stored([], { race_distance_m: 1200 }), OFF);
  assert.equal(acc.stabilizer.samples.extra.length, 20);
  assert.deepEqual(acc.stabilizer.samples.gapPageOnly, [{ raceId: "2026-10-01-02-1", wind: 6, wave: 5 }]);
  assert.deepEqual(acc.distance, { short: { mismatch: 1 }, samples: [{ raceId: "2026-10-01-02-2", stored: 1200, now: 1800 }] });
});

test("対照の選び方は、12/29 以降の札の無い全部と、欠けの前の安定板のあった会場・日の札の無い物", () => {
  const r = (race_id, ...race_labels) => ({ race_id, race_labels });
  const rows = [r("2026-06-01-02-01", COL), r("2026-06-01-02-02"), r("2026-06-01-02-03", "進入固定"), r("2026-06-01-03-01"), r("2026-06-02-02-01"), r("2026-10-01-02-01"), r("2026-12-29-05-01"), r("2026-12-29-05-02", COL)];
  assert.deepEqual(fields.controlRaceIds(rows), ["2026-06-01-02-02", "2026-12-29-05-01"]);
});

test("札の行の読みは NULL でない行を期間で絞り、1000 行を越えても読み切る", async () => {
  const sent = [];
  const fetch = async (url) => {
    sent.push(new URL(url));
    const rows = Array.from({ length: sent.length === 1 ? 1000 : 4 }, (_, i) => ({ race_id: String(i), race_labels: [] }));
    return new Response(JSON.stringify(rows), { status: 200, headers: { "content-type": "application/json" } });
  };
  const client = createClient("http://db.invalid", "test-key", { global: { fetch } });
  assert.equal((await listLabelRows(client, "2026-05-07", "2026-09-20")).length, 1004);
  assert.equal(sent[0].searchParams.get("race_labels"), "not.is.null");
  assert.deepEqual(sent[0].searchParams.getAll("race_id"), ["gte.2026-05-07", "lte.2026-09-20-99-99"]);
  assert.equal(sent[1].searchParams.get("offset"), "1000");
});

const PAGE = fs.readFileSync(new URL("../lib/__fixtures__/raceInfo/racelist-2026-09-21-10-04-stabilizer-1200m.html", import.meta.url), "utf8");

test("shadow は (b) の後に対照を取り、安定板だけに数えて、前の式の合否も並べる", async () => {
  const urls = [];
  const ranges = [];
  const io = {
    listStoredRaceIds: async () => [],
    listLabeledRaceIds: async () => [],
    listLabelRows: async (_c, from, to) => (ranges.push([from, to]), from === "2026-12-29" ? [{ race_id: "2026-12-29-10-01", race_labels: [] }] : []),
    listStoredCondition: async () => stored([]),
  };
  const politeFetch = async (url) => (urls.push(url), { status: 200, text: async () => PAGE });
  const ctx = { mode: "shadow", now: () => new Date("2026-12-09T16:00:00Z"), politeFetch, client: {}, state: { cursor: { v0: { phase: "a", i: 999, j: 0 } } }, shouldStop: () => false };
  const res = await runRacelistBackfill(ctx, { io, pacer: { wait: async () => {} } });
  assert.deepEqual(ranges, [["2026-05-07", "2026-09-20"], ["2026-12-29", "2026-12-30"]]);
  assert.deepEqual(urls.map((u) => new URL(u).searchParams.get("hd")), ["20261229"]);
  const { phase, labels, c } = res.cursor.v0;
  assert.deepEqual([phase, c, labels.stabilizer.extra, labels.stabilizer.negDay, labels.cols, labels.races], ["done", 1, 1, 1, undefined, undefined]);
  assert.equal(res.report.v0.verdicts[COL].pass, false);
  assert.equal(res.report.v0.verdicts[`${COL}（前の式）`].pass, null);
});
