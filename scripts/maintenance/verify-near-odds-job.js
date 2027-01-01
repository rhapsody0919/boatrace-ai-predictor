/**
 * verify-near-odds-job.js - 締切2分前・1分前の3連単オッズの取得（job 'odds_near'）が、狙いの時刻まで待って取り、締切以後の値を書かないことを守る。
 * DB にも取得先にも接続しない（締切の読み取り・書き込み・待ち・時計を差し替え、公式の実ページの控えを返す）。
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { load } from "cheerio";
import { parseTrifectaAll } from "../lib/oddsParser.js";
import { createNearOddsSlotHandler } from "../lib/scrapeJobs/nearOddsHandlers.js";
import { BreakerOpenError } from "../lib/scrapeJobs/circuitBreaker.js";
import { cronWiring } from "./verifyData/cronWiring.js";

const warned = [];
console.warn = (message) => warned.push(String(message));

const fixture = (name) =>
  readFileSync(new URL(`../lib/__fixtures__/odds/${name}`, import.meta.url), "utf8");
// 2026-09-29 の 21 場 2R の発売中のページ（締切予定 09:10、オッズ更新時間 8:14）と、締切時オッズのページ
const ON_SALE = fixture("odds3t-predeadline-2026-09-29-21-02.html");
const FINAL = fixture("odds3t-2026-09-19-05-01.html");
const RACE_ID = "2026-09-29-21-02";
const at = (hhmmss) => new Date(`2026-09-29T${hhmmss}+09:00`);

/** 1スロットを回す。時計は、待ちと応答の遅れ（latencySec）の分だけ進む */
async function run({
  start,
  offset = -3,
  mode = "live",
  html = ON_SALE,
  status = 200,
  latencySec = 8,
  startTime = "09:10:00",
  thrown,
  table = new Map(),
}) {
  let now = at(start).getTime();
  const slept = [];
  const urls = [];
  const handle = createNearOddsSlotHandler({
    loadStartTime: async () => startTime,
    save: async (_client, row) => table.set(`${row.race_id}/${row.minutes_before}`, row),
    sleep: async (ms) => {
      slept.push(ms);
      now += ms;
    },
  });
  const result = await handle(
    { race_id: RACE_ID, offset_min: offset },
    {
      mode,
      client: null,
      now: () => new Date(now),
      politeFetch: async (url) => {
        urls.push(url);
        if (thrown) throw thrown;
        now += latencySec * 1000;
        return new Response(html, { status });
      },
    },
  );
  return { result, slept, urls, table, rows: [...table.values()] };
}

// 起動が分の 0・27・59 秒: 締切の120秒前（09:08:00）まで待ってから取る
for (const sec of [0, 27, 59]) {
  const r = await run({ start: `09:07:${String(sec).padStart(2, "0")}` });
  assert.deepEqual(r.slept, [(60 - sec) * 1000], `起動 ${sec} 秒の待ち`);
  assert.equal(r.result.outcome, "ok");
  assert.equal(r.rows[0].requested_at, at("09:08:00").toISOString());
  assert.equal(r.rows[0].captured_at, at("09:08:08").toISOString());
}
// 保存する行の中身と、取るのが3連単の1ページだけであること
{
  const r = await run({ start: "09:08:00", offset: -2 });
  const [row] = r.rows;
  assert.deepEqual(r.slept, [60_000]);
  assert.deepEqual(r.urls, ["https://www.boatrace.jp/owpc/pc/race/odds3t?rno=2&jcd=21&hd=20260929"]);
  assert.equal(row.race_id, RACE_ID);
  assert.equal(row.minutes_before, 1);
  assert.equal(row.deadline_at, at("09:10:00").toISOString());
  assert.equal(row.official_updated_at, "08:14");
  assert.equal(Object.keys(row.trifecta_all).length, 120);
  assert.equal(r.result.rowsWritten, 1);
}
// 票0（0.0）は 0 のまま残る
{
  const zero = ON_SALE.replace(/(<td class="oddsPoint[^"]*">)\s*[\d.]+\s*(<\/td>)/, "$10.0$2");
  const r = await run({ start: "09:07:30", html: zero });
  assert.ok(Object.values(r.rows[0].trifecta_all).includes(0));
  assert.equal(Object.keys(r.rows[0].trifecta_all).length, 120);
}
// 起動が1回抜けて次の分: 狙いの40秒後までは取り、超えたら取らない
{
  const near = await run({ start: "09:08:40" });
  assert.equal(near.result.outcome, "ok");
  assert.deepEqual(near.slept, []);
  const late = await run({ start: "09:08:41" });
  assert.equal(late.result.outcome, "no_values");
  assert.match(late.result.error, /狙いを過ぎた/);
  assert.equal(late.urls.length, 0);
  assert.equal(late.rows.length, 0);
}
// 待ちが上限を超える（締切が後ろへ動いた）: 眠らず、狙いの1分前へ戻す
{
  const r = await run({ start: "09:06:00" });
  assert.equal(r.result.outcome, "not_due");
  assert.equal(r.result.releaseAttempt, true);
  assert.deepEqual(r.result.retryAt, at("09:07:00"));
  assert.equal(r.urls.length + r.slept.length, 0);
}
// 書かない応答: 締切以後の受け取り・締切時オッズ・発売前・締切の食い違い・解析0件
{
  const cases = [
    ["締切ちょうどの受け取り", { start: "09:08:00", offset: -2, latencySec: 60 }, "no_values", /締切以後/],
    ["締切時オッズ", { start: "09:07:30", html: FINAL }, "no_values", /締切時オッズ/],
    ["発売前", { start: "09:07:30", html: "<html><body></body></html>" }, "no_values"],
    ["締切の食い違い", { start: "09:12:30", startTime: "09:15:00" }, "no_values"],
    ["解析0件", { start: "09:07:30", html: '<table><tr><td class="oddsPoint">1.0</td></tr></table>' }, "error"],
    ["403", { start: "09:07:30", status: 403 }, "error"],
    ["429", { start: "09:07:30", status: 429 }, "error"],
  ];
  for (const [label, options, outcome, reason = /./] of cases) {
    const r = await run(options);
    assert.equal(r.result.outcome, outcome, label);
    assert.match(r.result.error, reason, label);
    assert.equal(r.rows.length, 0, label);
    assert.equal(r.result.rowsWritten, 0, label);
  }
}
// 公式の締切の行が読めないときは、書くが1行知らせる
{
  warned.length = 0;
  const r = await run({ start: "09:07:30", html: ON_SALE.replace("締切予定時刻", "") });
  assert.equal(r.result.outcome, "ok");
  assert.equal(warned.filter((w) => w.includes("締切の行が読めず")).length, 1);
}
// 出ている艇の全順列がそろわない応答は書かない。欠場（5艇の60通り）は ok
{
  const blank = (pick) => {
    const $ = load(ON_SALE);
    const cells = $(".oddsPoint");
    cells.each((i, cell) => $(cell).text(String(i + 1)));
    const comboAt = new Map([...parseTrifectaAll($)].map(([combo, i]) => [i - 1, combo]));
    cells.each((i, cell) => {
      if (pick(comboAt.get(i))) $(cell).text("欠場");
    });
    return $.html();
  };
  const short = await run({ start: "09:07:30", html: blank((c) => c === "1-2-3") });
  assert.equal(short.result.outcome, "error");
  assert.match(short.result.error, /6艇で119通り/);
  assert.equal(short.rows.length, 0);
  const five = await run({ start: "09:07:30", html: blank((c) => c.includes("6")) });
  assert.equal(five.result.outcome, "ok");
  assert.equal(Object.keys(five.rows[0].trifecta_all).length, 60);
}
// ブレーカーと DB の失敗は例外のまま（共通ラッパが再試行にする）
await assert.rejects(
  run({ start: "09:07:30", thrown: new BreakerOpenError("host:boatrace.jp", 1) }),
  BreakerOpenError,
);
// shadow は取得・解析だけ
{
  const r = await run({ start: "09:07:30", mode: "shadow" });
  assert.equal(r.result.outcome, "ok");
  assert.equal(r.result.resultDigest, "3t:120");
  assert.equal(r.result.rowsWritten, 0);
  assert.equal(r.rows.length, 0);
}
// 再実行で行が増えない（2分前と1分前は別の行）
{
  const table = new Map();
  await run({ start: "09:07:30", table });
  await run({ start: "09:07:45", table });
  await run({ start: "09:08:30", offset: -2, table });
  assert.deepEqual([...table.keys()], [`${RACE_ID}/2`, `${RACE_ID}/1`]);
}
// 既定の読み取り・書き込み: 失敗は例外。upsert の競合の列は race_id と minutes_before
{
  const calls = [];
  const client = (readError, writeError) => ({
    from: (table) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { start_time: "09:10:00" }, error: readError }),
        }),
      }),
      upsert: async (_row, options) => {
        calls.push([table, options.onConflict]);
        return { error: writeError };
      },
    }),
  });
  const handle = createNearOddsSlotHandler({ sleep: async () => {} });
  const ctx = (c) => ({
    mode: "live",
    client: c,
    now: () => at("09:08:00"),
    politeFetch: async () => new Response(ON_SALE),
  });
  const slot = { race_id: RACE_ID, offset_min: -3 };
  assert.equal((await handle(slot, ctx(client(null, null)))).outcome, "ok");
  assert.deepEqual(calls, [["race_odds_near", "race_id,minutes_before"]]);
  await assert.rejects(handle(slot, ctx(client({ message: "read" }, null))), /締切の読み取り/);
  await assert.rejects(handle(slot, ctx(client(null, { message: "write" }))), /書き込みに失敗/);
}

// Cron の口: 他の cron と同じ共通ラッパ（job='odds_near'・このハンドラー）で、認証が無ければ 401
{
  const api = await cronWiring(() => import("../../api/cron/odds-near.js"));
  assert.equal(api.config.maxDuration, 150);
  assert.equal(api.made.length, 1);
  assert.equal(api.handler, api.made[0].handler);
  assert.equal(api.made[0].options.job, "odds_near");
  assert.equal(String(api.made[0].options.handleSlot), String(createNearOddsSlotHandler()));
  process.env.CRON_SECRET = "dummy-secret-for-verify";
  for (const headers of [{}, { authorization: "Bearer wrong" }]) {
    let status;
    const res = { status: (code) => ((status = code), res), json: () => res };
    await api.handler({ headers }, res);
    assert.equal(status, 401);
  }
}

process.stdout.write("verify-near-odds-job: ALL PASS\n");
