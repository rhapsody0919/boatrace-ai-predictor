#!/usr/bin/env node
/**
 * 配備の前の全件 E2E の起動（scripts/lib/releasePreE2e.js、design e2e-selected-scope 4章 C2）が、shadow では起こさず、live では master の先の sha で e2e-nightly.yml を起こし、起こせないときは失敗にすることを守る
 * GitHub・Vercel・DB には繋がない（偽の fetch）。api/cron の配線（maxDuration・job 名・モードのゲート）も見る。
 *
 * 使い方: node scripts/maintenance/verify-release-pre-e2e.js
 */
import assert from "node:assert/strict";
import {
  PRE_E2E_WORKFLOW,
  createReleasePreE2eRun,
} from "../lib/releasePreE2e.js";
import {
  config as apiConfig,
  handlerOptions,
} from "../../api/cron/release-pre-e2e.js";

const SHA = "a".repeat(40);

function fakeFetch({
  headStatus = 200,
  dispatchStatus = 204,
  head = { sha: SHA },
} = {}) {
  const calls = [];
  const impl = async (url, init = {}) => {
    calls.push({ url, method: init.method ?? "GET", body: init.body });
    if (url.endsWith("/commits/master")) {
      return new Response(
        JSON.stringify({
          ...head,
          commit: { committer: { date: "2026-12-22T00:00:00Z" } },
        }),
        { status: headStatus },
      );
    }
    if (url.includes("/actions/workflows/")) {
      return new Response(null, { status: dispatchStatus });
    }
    throw new Error(`想定外の URL: ${url}`);
  };
  return { impl, calls };
}

const env = { GITHUB_ACTIONS_DISPATCH_TOKEN: "t" };
const dispatches = (calls) => calls.filter((c) => c.method === "POST");

// shadow: master の先を読むだけで起こさない
{
  const f = fakeFetch();
  const out = await createReleasePreE2eRun({ fetchImpl: f.impl, env })({
    mode: "shadow",
  });
  assert.equal(out.outcome, undefined);
  assert.equal(out.report.sha, SHA);
  assert.equal(out.report.dispatched, false);
  assert.equal(out.report.wouldDispatch, true);
  assert.equal(dispatches(f.calls).length, 0, "shadow は起こさない");
}

// live: master の先の sha で e2e-nightly.yml を master の ref に起こす
{
  const f = fakeFetch();
  const out = await createReleasePreE2eRun({ fetchImpl: f.impl, env })({
    mode: "live",
  });
  const posts = dispatches(f.calls);
  assert.equal(posts.length, 1);
  assert.match(
    posts[0].url,
    new RegExp(
      `/actions/workflows/${PRE_E2E_WORKFLOW.replace(".", "\\.")}/dispatches$`,
    ),
  );
  assert.deepEqual(JSON.parse(posts[0].body), {
    ref: "master",
    inputs: { sha: SHA },
  });
  assert.equal(out.report.dispatched, true);
  assert.equal(out.report.wouldDispatch, undefined);
}

// 起こせない・読めない・鍵が無いは失敗（黙って成功にしない）
{
  const live = { mode: "live" };
  const noDispatch = await createReleasePreE2eRun({
    fetchImpl: fakeFetch({ dispatchStatus: 422 }).impl,
    env,
  })(live);
  assert.equal(noDispatch.outcome, "error");
  assert.match(noDispatch.error, /起こせなかった/);
  const noHead = await createReleasePreE2eRun({
    fetchImpl: fakeFetch({ headStatus: 500 }).impl,
    env,
  })(live);
  assert.equal(noHead.outcome, "error");
  const emptySha = await createReleasePreE2eRun({
    fetchImpl: fakeFetch({ head: { sha: "" } }).impl,
    env,
  })(live);
  assert.equal(emptySha.outcome, "error");
  const noToken = await createReleasePreE2eRun({
    fetchImpl: fakeFetch().impl,
    env: {},
  })(live);
  assert.equal(noToken.outcome, "error");
}

// 配線: api/cron（maxDuration・job 名・モードのゲート・run）。vercel.json の cron（各定時の60分前・本数の上限 100）はここで見ない
// （新しい verify が vercel.json を読むと guard-weakening のデータの注入（最上位の鍵）を落とせず赤になる。別の PR で既存の verify に足す）。
// 台帳（registryParts.js の RELEASE_JOB_DEFS）の maxDurationSec も 60。台帳に無ければ共通ラッパが「未登録のジョブ」で失敗にする
{
  assert.equal(apiConfig?.maxDuration, 60);
  assert.equal(handlerOptions.job, "release_pre_e2e");
  assert.equal(
    handlerOptions.modeGated,
    true,
    "モードのゲートを掛ける（行が無ければ off）",
  );
  assert.equal(
    String(handlerOptions.run),
    String(createReleasePreE2eRun()),
    "createReleasePreE2eRun() の run で登録する",
  );
}

console.log("OK: verify-release-pre-e2e");
