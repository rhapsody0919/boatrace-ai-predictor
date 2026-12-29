#!/usr/bin/env node
/**
 * 選手ページの本文と種は、入にした選手にだけ両方そろって入り、切・対象外・材料の欠けでは head だけの今の応答になること。
 *
 * fetch を差し替えて respondWithPageHead を直に呼ぶ（ネットに出ない）。
 * 1. 未設定・PAGE_HTML_ENABLED が "1" でない・知らない形は、本文も種も入らない
 * 2. racer は全員、racer:N は番号 % 100 < N の選手だけ
 * 3. 本文が無い・版違い・別の選手・外枠に空の #root が無いときは head だけ
 * 4. 値の中の $ 記号と `<` が HTML を崩さない
 * 5. 時間切れの行に、間に合った側の時間が残る
 */
import assert from "node:assert/strict";
import { respondWithPageHead } from "../../api/_lib/pageHeadMiddleware.js";
import { PAGE_HEAD_VERSION } from "../../src/pure/pageHead.js";
import { buildRacerSeed, RACER_SEED_VERSION } from "../../src/pure/racerSeed.js";

const SHELL = '<!doctype html><html><head><title>既定</title></head><body><div id="root"></div></body></html>';
const BODY = '<div data-raw-body="racer:4320"><h1>峰竜太 $& $1</h1></div>';
// 種は /api/page-head と同じ関数で作る（作る側と差し込む側の食い違いを拾う）
const material = {
  profile: { name: "峰</script>$&" },
  grade: "A1",
  latestRaceId: "2026-12-20-24-07",
  periodRows: [{ period_year: 2026, period_no: 2 }, { period_year: 2026, period_no: 1 }],
};
const seed = buildRacerSeed(material, "4320");
const head = (extra) => ({
  v: PAGE_HEAD_VERSION, kind: "racer", title: "峰竜太", description: "説明",
  canonical: "https://www.boat-ai.jp/racer/4320", jsonLd: [], seed, bodyHtml: BODY, ...extra,
});

async function run({ kinds, enabled = "1", json = head(), shell = SHELL, headFetch, timeoutMs }) {
  const logs = [];
  const res = await respondWithPageHead(new Request("https://www.boat-ai.jp/racer/4320"), {
    env: { PAGE_HEAD_KINDS: "racer", PAGE_HTML_ENABLED: enabled, PAGE_HTML_KINDS: kinds },
    fetchImpl: async (url) => {
      if (String(url).endsWith("/index.html")) return new Response(shell);
      return headFetch ? headFetch() : new Response(JSON.stringify(json));
    },
    log: (line) => logs.push(JSON.parse(line)),
    waitUntil: () => {},
    timeoutMs,
  });
  return { html: res ? await res.text() : null, log: logs.at(-1) };
}

const headOnly = (r, body, label) => {
  assert.ok(r.html.includes("<title") && r.html.includes("峰竜太"), label);
  assert.ok(!r.html.includes("data-raw-body"), label);
  assert.ok(!r.html.includes('id="racer-seed"'), label);
  assert.equal(r.log.body, body, label);
};

for (const [kinds, enabled] of [[undefined, "1"], ["", "1"], ["venue", "1"], ["racer:101", "1"], ["racer:x", "1"], ["racer", "0"]]) {
  headOnly(await run({ kinds, enabled }), undefined, `${kinds}/${enabled}`);
}

// 4320 % 100 = 20
for (const kinds of ["racer", "venue,racer:21", "racer:100"]) {
  const { html, log } = await run({ kinds });
  assert.equal(log.body, "injected", kinds);
  assert.ok(html.includes(`<div id="root">${BODY}</div>`), kinds);
  const text = /<script type="application\/json" id="racer-seed">(.*?)<\/script>/s.exec(html)[1];
  assert.ok(!text.includes("<"), kinds);
  assert.deepEqual(
    JSON.parse(text),
    { seedV: RACER_SEED_VERSION, racerId: "4320", profile: material.profile, grade: "A1", latestRaceDate: "2026-12-20", periodRows: material.periodRows },
    kinds,
  );
}
for (const kinds of ["racer:20", "racer:0"]) headOnly(await run({ kinds }), "cohort_out", kinds);

headOnly(await run({ kinds: "racer", json: head({ bodyHtml: null, seed: null }) }), "no_body", "本文なし");
for (const extra of [{ seed: { ...seed, seedV: RACER_SEED_VERSION + 1 } }, { seed: { ...seed, racerId: "3941" } }]) {
  headOnly(await run({ kinds: "racer", json: head(extra) }), "not_injectable", "種の違い");
}
const filled = await run({ kinds: "racer", shell: SHELL.replace('<div id="root"></div>', '<div id="root">x</div>') });
assert.equal(filled.log.body, "not_injectable");
assert.ok(!filled.html.includes('id="racer-seed"'));

// 上限の時計は unref なので、試験の間だけ別の時計で待ちを保つ
const keep = setInterval(() => {}, 1000);
const slow = await run({ kinds: "racer", headFetch: () => new Promise(() => {}), timeoutMs: 30 }).finally(() =>
  clearInterval(keep),
);
assert.equal(slow.log.outcome, "timeout");
assert.equal(typeof slow.log.shell_ms, "number");

console.log("verify-racer-body-inject: OK");
