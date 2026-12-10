/**
 * 5号艇・6号艇アラートの朝のジョブの起動の配線（api/cron/outer-alert-dispatch.js → outer-alert-morning.yml、ops-draft §4）を守る。
 * DB・GitHub には繋がない（偽の fetch）。
 *
 *   (a) 起動: outer_alert_morning は outer-alert-morning.yml を master で inputs 空で dispatch する。shadow は起動しない
 *   (b) workflow: workflow_dispatch だけで起動し（schedule を使わない・日付の入力を持たない）、concurrency の group と失敗の Slack がある
 *   (c) レジストリ: outer_alert_dispatch は monitor・failureAlertAfter 1、validateRegistry が通る
 *   (d) api/cron: maxDuration がレジストリと一致し、モードのゲートを掛け、outer_alert_morning を起動する
 *   (e) vercel.json: cron は H3 で足す。あるなら UTC 22:40・23:10（JST 07:40・08:10）の2本だけ
 *
 * 使い方: node scripts/maintenance/verify-outer-alert-dispatch.js
 */
import { DISPATCH_WORKFLOWS, createAnalogyDispatchRun } from "../lib/analogyDispatch.js";
import { SCRAPE_JOBS, validateRegistry } from "../lib/scrapeJobs/registry.js";
import { cronWiring } from "./verifyData/cronWiring.js";
import { readWorkflow } from "./verifyData/outer-alert-dispatch-workflow.js";
import vercel from "../../vercel.json" with { type: "json" };

const SCHEDULES = ["10 23 * * *", "40 22 * * *"];
let failures = 0;
const check = (ok, label, detail = "") => {
  console.log(`${ok ? "✅" : "❌"} ${label}${ok || !detail ? "" : `\n   ${detail}`}`);
  if (!ok) failures++;
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const ENV = { GITHUB_ACTIONS_DISPATCH_TOKEN: "t0ken" };
const ctxOf = (mode) => ({ now: () => new Date("2026-12-11T07:40:00+09:00"), client: null, mode });
function fakeFetch() {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url, init });
    return { ok: true, status: 204, text: async () => "" };
  };
  f.calls = calls;
  return f;
}

// (a) 起動
{
  const f = fakeFetch();
  const r = await createAnalogyDispatchRun("outer_alert_morning", { fetchImpl: f, env: ENV })(ctxOf("live"));
  check(
    r.report?.dispatched === true &&
      f.calls.length === 1 &&
      f.calls[0].url.endsWith("/actions/workflows/outer-alert-morning.yml/dispatches") &&
      same(JSON.parse(f.calls[0].init.body), { ref: "master", inputs: {} }),
    "(a) outer_alert_morning は outer-alert-morning.yml を master で inputs 空で起動する",
    JSON.stringify(f.calls[0] ?? r),
  );
  const g = fakeFetch();
  const s = await createAnalogyDispatchRun("outer_alert_morning", { fetchImpl: g, env: ENV })(ctxOf("shadow"));
  check(s.report?.wouldDispatch === true && g.calls.length === 0, "(a) shadow は起動しない", JSON.stringify(s));
}

// (b) workflow（.github/workflows の yml の本文。コードではない）
{
  const def = DISPATCH_WORKFLOWS.outer_alert_morning;
  const wf = readWorkflow(def?.workflow ?? "");
  check(wf !== "", "(b) outer-alert-morning.yml がある（H2）", def?.workflow);
  check(
    /^ {2}workflow_dispatch:\s*$/m.test(wf) && !/^\s*schedule:/m.test(wf) && !/^ {6}date:/m.test(wf),
    "(b) workflow_dispatch だけで起動し、schedule と日付の入力を持たない（起動の日付は今日に固定）",
  );
  check(
    /group:\s*outer-alert-morning\b/.test(wf) && /cancel-in-progress:\s*false/.test(wf) && /if: failure\(\)/.test(wf),
    "(b) concurrency の group（07:40 と 08:10 を並べない・取り消さない）と失敗の Slack",
  );
}

// (c) レジストリ
{
  const def = SCRAPE_JOBS.outer_alert_dispatch;
  check(
    def?.kind === "monitor" && def.failureAlertAfter === 1 && def.maxDurationSec === 60,
    "(c) outer_alert_dispatch: monitor・failureAlertAfter 1・maxDurationSec 60",
    JSON.stringify(def),
  );
  check(same(validateRegistry(), []), "(c) validateRegistry が通る", JSON.stringify(validateRegistry()));
}

// (d) api/cron（本文の字は読まず、export と共通ラッパへ渡した引数で見る）
{
  const api = await cronWiring(() => import("../../api/cron/outer-alert-dispatch.js"));
  const opts = api.made[0]?.options ?? {};
  const shadow = await opts.run?.(ctxOf("shadow"));
  const got = {
    maxDuration: api.config?.maxDuration,
    job: opts.job,
    modeGated: opts.modeGated,
    target: shadow?.report?.target,
    exported: api.made.length === 1 && api.handler === api.made[0].handler,
  };
  const want = {
    maxDuration: SCRAPE_JOBS.outer_alert_dispatch?.maxDurationSec,
    job: "outer_alert_dispatch",
    modeGated: true,
    target: "outer_alert_morning",
    exported: true,
  };
  check(same(got, want), "(d) api/cron/outer-alert-dispatch.js: maxDuration・job・モードのゲート・起動の対象", JSON.stringify(got));
  // 認証の無い・違う呼び出しは 401 で返し、DB に繋がない（共通ラッパの CRON_SECRET の確かめ）
  const saved = process.env.CRON_SECRET;
  process.env.CRON_SECRET = "verify-secret";
  const statusOf = async (authorization) => {
    let code = 0;
    const res = { status: (c) => ((code = c), { json: () => code }) };
    await api.handler({ headers: authorization === undefined ? {} : { authorization } }, res);
    return code;
  };
  const codes = [await statusOf(undefined), await statusOf("Bearer wrong-secret"), await statusOf("verify-secret")];
  if (saved === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = saved;
  check(same(codes, [401, 401, 401]), "(d) 認証が無い・違う呼び出しは 401（DB に繋がない）", JSON.stringify(codes));
}

// (e) vercel.json
{
  const crons = vercel.crons.filter((c) => c.path === "/api/cron/outer-alert-dispatch").map((c) => c.schedule).sort();
  check(
    crons.length === 0 || same(crons, SCHEDULES),
    "(e) vercel.json: 無い（H3 の前）か、UTC 22:40・23:10（JST 07:40・08:10）の2本だけ",
    JSON.stringify(crons),
  );
}

if (failures > 0) {
  console.error(`verify-outer-alert-dispatch: ${failures} 件の失敗`);
  process.exit(1);
}
console.log("verify-outer-alert-dispatch: OK");
