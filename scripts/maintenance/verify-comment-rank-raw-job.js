// コメント順位（AI）の原文の取得（scripts/lib/commentRankRawJob.js）が、徳山は D−1・三国は D のページを開催の R だけ取り、races_init を待ち、shadow では書かず、書くときは挿入と戻りだけを送ることを守る。
// 取得先・DB に接続しない（fetch・races・DB を差し替える）。文は架空。設計 docs/design/comment-ashi-rank/daily-llm-rank.md §3 段1。
import { test } from "node:test";
import assert from "node:assert/strict";
import { planSites, runCommentRankRawJob, writeRawRows } from "../lib/commentRankRawJob.js";
import { SCRAPE_JOBS } from "../lib/scrapeJobs/registry.js";
import { sha256Hex } from "../lib/commentRankRaw.js";

const D = "2026-12-14";
const sched = (venue, n) => Array.from({ length: n }, (_, i) => ({ venue_code: venue, race_no: i + 1 }));
const tokuyamaHtml = (text) =>
  `<table>${[1, 2, 3, 4, 5, 6].map((b) => `<tr class='odd'> <td class='col1 icon_mark ' rowspan='3'></td> <td class='col2 waku tei_color${b}' rowspan='3'>${b}</td> <td class='col3' rowspan='3'><ul><li class='com-toban'>A1/${4000 + b}</li></ul></td> <td class='col8' rowspan='3'><a data-url='?motor_no=1${b}'>1${b}</a></td> <td class='col10 comment' rowspan='3'>${text}${b}</td> <td class='col11'>出足：</td> </tr> <tr class='odd'> <td class='col11-2'>伸足：</td> </tr> <tr class='odd'> <td class='col11-3'>回足：</td> </tr>`).join("")}</table>`;

/** 最小の偽の Supabase（scrape_job_state の読みと、原文の表の読み・挿入・更新を記録） */
function fakeClient({ racesInit = { mode: "live", last_target_date: D }, existing = [] } = {}) {
  const calls = [];
  const chain = (table) => {
    const q = { table, filters: [] };
    const self = {
      select: () => self, eq: (c, v) => (q.filters.push(["eq", c, v]), self), in: (c, v) => (q.filters.push(["in", c, v]), self),
      order: () => self, range: () => Promise.resolve({ data: existing, error: null }),
      maybeSingle: () => Promise.resolve({ data: racesInit, error: null }),
      upsert: (rows, opts) => (calls.push({ op: "upsert", table, rows, opts }), Promise.resolve({ error: null })),
      update: (patch) => ({ match: (k) => (calls.push({ op: "update", table, patch, key: k }), Promise.resolve({ error: null })) }),
    };
    return self;
  };
  return { from: chain, calls };
}

const ctxOf = (client, { mode = "shadow", at = "2026-12-14T05:40:00+09:00" } = {}) => ({
  targetDate: D, mode, state: null, client, now: () => new Date(at), shouldStop: () => false, politeFetch: fetch,
});

test("登録簿: 05:40 指定・最後は 06:40・両場のホストとページのパス", () => {
  const def = SCRAPE_JOBS.comment_rank_raw;
  assert.equal(def.targetTimeJst, "05:40");
  assert.equal(def.finalRunAfterJst, "06:40");
  assert.deepEqual(def.hosts, ["www.boatrace-tokuyama.jp", "www.boatrace-mikuni.jp"]);
});

test("取る場: 徳山は D−1 のページを D−1 の R だけ、三国は D のページ。徳山の節の初日は対象外", () => {
  const sites = planSites(D, [...sched(18, 12), ...sched(10, 11)], sched(18, 10));
  assert.deepEqual(sites.map((s) => [s.venueCode, s.pageDate, s.races.length]), [[18, "2026-12-13", 10], [10, D, 11]]);
  assert.match(sites[0].url(sites[0].pageDate, 3), /^https:\/\/www\.boatrace-tokuyama\.jp\/modules\/yosou\/syussou\.php\?day=20261213&race=3&if=1$/);
  assert.deepEqual(planSites(D, sched(18, 12), []).length, 0, "D−1 に徳山の開催が無い");
  assert.deepEqual(planSites(D, sched(5, 12), sched(18, 12)).length, 0, "D に2場とも開催が無い");
});

test("races_init が D を済ませていなければ待ち（incomplete）、最後の起動でも待ちなら error", async () => {
  const client = fakeClient({ racesInit: { mode: "live", last_target_date: "2026-12-13" } });
  const deps = { getSchedule: async () => { throw new Error("呼ばない"); }, fetchHtml: async () => { throw new Error("呼ばない"); } };
  const waiting = await runCommentRankRawJob(ctxOf(client), deps);
  assert.equal(waiting.incomplete, true);
  const last = await runCommentRankRawJob(ctxOf(client, { at: "2026-12-14T06:40:00+09:00" }), deps);
  assert.equal(last.outcome, "error");
});

test("D の races が0件は error（0件を成功にしない）", async () => {
  const got = await runCommentRankRawJob(ctxOf(fakeClient()), { getSchedule: async () => [], fetchHtml: async () => "" });
  assert.equal(got.outcome, "error");
});

test("shadow: 徳山の D−1 のページを取って解析し、表へ書かない", async () => {
  const client = fakeClient();
  const urls = [];
  const got = await runCommentRankRawJob(ctxOf(client), {
    getSchedule: async (date) => (date === D ? sched(18, 2) : sched(18, 2)),
    fetchHtml: async (url) => (urls.push(url), tokuyamaHtml("架空")),
    sleep: async () => {},
  });
  assert.equal(urls.length, 2);
  assert.ok(urls.every((u) => u.includes("day=20261213")));
  assert.equal(got.rowsParsed, 6, "6人ぶんの文（2つのページで同じ選手）");
  assert.equal(got.rowsWritten, 0);
  assert.equal(client.calls.length, 0);
});

test("書き込み: 新しい文は ignore-duplicates の挿入、戻りは主キーの更新、最新と同じは送らない", async () => {
  const k = { venue_code: 18, racer_id: 4001, comment_date: "2026-12-13" };
  const row = (t) => ({ ...k, text_sha256: sha256Hex(t), comment_text: t, source_url: "https://www.boatrace-tokuyama.jp/modules/yosou/syussou.php?day=20261213&race=1&if=1" });
  const client = fakeClient({ existing: [
    { ...k, text_sha256: sha256Hex("A"), became_latest_at: "2026-12-13T21:00:00Z" },
    { ...k, text_sha256: sha256Hex("B"), became_latest_at: "2026-12-13T22:00:00Z" },
  ] });
  const n = await writeRawRows(client, [row("A"), { ...row("C"), racer_id: 4002 }]);
  assert.equal(n, 2);
  const up = client.calls.find((c) => c.op === "upsert");
  assert.equal(up.rows.length, 1);
  assert.deepEqual(up.opts, { onConflict: "venue_code,racer_id,comment_date,text_sha256", ignoreDuplicates: true });
  assert.ok(!("first_seen_at" in up.rows[0]) && !("became_latest_at" in up.rows[0]), "時刻は DB の既定に任せる");
  const upd = client.calls.find((c) => c.op === "update");
  assert.deepEqual(upd.key, { ...k, text_sha256: sha256Hex("A") });
  assert.deepEqual(Object.keys(upd.patch), ["became_latest_at"]);
});

test("既存の版の読みに失敗したら throw（全行を書かない）", async () => {
  const client = fakeClient();
  client.from = () => {
    const self = { select: () => self, eq: () => self, in: () => self, order: () => self, range: () => Promise.resolve({ data: null, error: { message: "boom" } }) };
    return self;
  };
  await assert.rejects(writeRawRows(client, [{ venue_code: 18, racer_id: 4001, comment_date: "2026-12-13", text_sha256: "x" }]), /全行を書かない/);
});
