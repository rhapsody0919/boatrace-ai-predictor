// レース詳細の束（ADR-0122）の読みの層が、素の Node で匿名キーだけを使い、読み以外を拒み、失敗を数え、要求どうしで混ざらないことを守る
import assert from "node:assert/strict";
import { currentRequest, runBundleRequest } from "../../api/_lib/raceBundleContext.js";
import { bundleKey } from "../../src/pure/raceBundle.js";
import { internalApiHeaders } from "../../api/_lib/internalApiHeaders.js";

const ORIGIN = "http://supabase.invalid";
process.env.VITE_SUPABASE_URL = ORIGIN;
process.env.VITE_SUPABASE_ANON_KEY = "anon-dummy";
process.env.SUPABASE_SERVICE_KEY = "service-dummy";
process.env.INTERNAL_API_KEY = "internal-dummy";

const seen = [];
let running = 0;
let peak = 0;
globalThis.fetch = async (input, init = {}) => {
  const url = String(input);
  seen.push({ url, headers: new Headers(init.headers), redirect: init.redirect });
  running += 1;
  peak = Math.max(peak, running);
  await new Promise((resolve) => setImmediate(resolve));
  running -= 1;
  if (url.includes("unreachable")) throw new Error("network");
  const slow = url.match(/slow(?:=(\d+))?/);
  if (slow) await new Promise((resolve) => setTimeout(resolve, Number(slow[1] ?? 50)));
  init.signal?.throwIfAborted();
  if (globalThis.emptyDay && url.includes("/api/predictions/")) return new Response('{"races":[]}');
  return new Response("[]", { status: url.includes("broken") ? 500 : 200 });
};
const options = { origin: "http://site.invalid", supabaseOrigin: ORIGIN, deadlineMs: 5000 };
const run = (work, extra = {}) => runBundleRequest({ ...options, ...extra }, work);

// 匿名キーだけで読む
const { supabase } = await import("../../src/services/supabaseClient.js");
assert.ok(supabase, "Node で client が作れない");
const viaClient = await run(() => supabase.from("venues").select("code"));
assert.equal(viaClient.reads.size, 1);
const sent = seen.at(-1).headers;
assert.equal(sent.get("apikey"), "anon-dummy");
assert.ok(![...sent.values()].some((v) => v.includes("service-dummy")), "サービスキーを送った");

// 読みの GET と名指しの RPC だけを通す。予想の /api は自サイトへ呼び、束には入れない
const rest = `${ORIGIN}/rest/v1`;
const mixed = await run(async () => {
  assert.ok(currentRequest());
  await fetch(`${rest}/venues?select=code`);
  await fetch(`${rest}/rpc/get_race_return_rate`, { method: "POST", body: "{}" });
  // 束の層は自分の名前（race-bundle）で付け直す
  await fetch("/api/predictions/2026-01-01", { headers: internalApiHeaders("verify") });
  for (const [url, init] of [
    [`${rest}/venues`, { method: "POST", body: "{}" }],
    [`${rest}/venues?id=eq.1`, { method: "DELETE" }],
    [`${rest}/rpc/get_predictions_by_date`, { method: "POST", body: "{}" }],
    [`${rest}/rpc/write_something`, { method: "POST", body: "{}" }],
    ["http://other.invalid/rest/v1/venues", {}],
    // 正しい host と同じ長さの別 host（パスの切り出しがずれず、host の確かめだけが止める）
    ["http://evilbase.invalid/rest/v1/venues", {}],
    // 解くと別の口になる URL は、前方一致が通っても読まない
    [`${rest}/venues/../../../auth/v1/users`, {}],
    [`${rest}/venues/%2e%2e/%2e%2e/%2e%2e/auth/v1/users`, {}],
    ["/api/predictions/../analogy/facts/x", {}],
    ["/api/analogy/facts/x", { headers: internalApiHeaders("verify") }],
  ])
    await assert.rejects(() => fetch(url, init), /束では読まない/, url);
});
assert.equal(mixed.reads.size, 2);
assert.equal(mixed.refused.length, 10);
const api = seen.find((s) => s.url === "http://site.invalid/api/predictions/2026-01-01");
assert.equal(api?.headers.get("x-ryujin-caller"), "race-bundle");
assert.equal(api.headers.get("x-ryujin-internal-key"), "internal-dummy");
assert.equal(api.redirect, "error", "合言葉つきの呼び出しが転送を追う");

// 失敗は fetch の層で数える
const statusOf = (result, path) => result.reads.get(bundleKey("GET", `${rest}/${path}`))?.status;
const failures = await run(async () => {
  await fetch(`${rest}/broken`);
  await fetch(`${rest}/unreachable`).catch((e) => assert.match(e.message, /network/));
});
assert.equal(statusOf(failures, "broken"), 500);
assert.equal(statusOf(failures, "unreachable"), 502);
const late = await run(() => fetch(`${rest}/slow`), { deadlineMs: 10 });
assert.equal(late.timedOut, true);
assert.equal(statusOf(late, "slow"), 504);

// 同時の読みは上限まで。要求どうしは混ざらず、要求の外は素通し
peak = 0;
const many = (name) => run(() => Promise.all(Array.from({ length: 20 }, (_, i) => fetch(`${rest}/${name}?i=eq.${i}`))));
const one = await many("a");
assert.equal(one.reads.size, 20);
assert.equal(peak, 12);
const [a, b] = await Promise.all([many("a"), many("b")]);
assert.ok([...a.reads.keys()].every((k) => k.includes("/a?")));
assert.ok([...b.reads.keys()].every((k) => k.includes("/b?")));
assert.equal(currentRequest(), null);
assert.equal((await fetch("http://other.invalid/x")).status, 200);

// 同じ読みは束の中で1回。失敗は控えない。全選手の一覧は束をまたいで使い回し、どの束の読みにも入る
const count = (part) => seen.filter((s) => s.url.includes(part)).length;
await run(() => Promise.all([fetch(`${rest}/twice`), fetch(`${rest}/twice`)]));
assert.equal(count("/twice"), 1);
await run(async () => {
  await fetch(`${rest}/broken_again`);
  await fetch(`${rest}/broken_again`);
});
assert.equal(count("/broken_again"), 2, "失敗を控えた");
const list = `${rest}/racer_profiles?select=racer_id%2Cname%2Cbranch&offset=0`;
for (const result of [await run(() => fetch(list)), await run(() => fetch(list))]) assert.equal(result.reads.size, 1);
assert.equal(count("racer_profiles"), 1, "一覧を束ごとに読んだ");

// 使い回す読みが失敗したら、相乗りして待った束にも失敗が残る（欠けた束が「完全」にならない）
const brokenList = `${rest}/racer_profiles?select=racer_id%2Cname&unreachable=1`;
const both = await Promise.all([1, 2].map(() => run(() => fetch(brokenList).catch(() => null))));
for (const result of both) assert.equal(result.reads.get(bundleKey("GET", brokenList))?.status, 502);

// 使い回す読みは、最初の要求の打ち切りを持たない（切れる直前に出した読みでも、相乗りした束には届く）
const slowList = `${rest}/racer_profiles?select=racer_id%2Cname%2Cbranch&slow=250`;
const [, waiter] = await Promise.all([
  run(async () => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    await fetch(slowList).catch(() => null);
  }, { deadlineMs: 400 }),
  new Promise((resolve) => setTimeout(resolve, 350)).then(() => run(() => fetch(slowList))),
]);
assert.equal(statusOf(waiter, "racer_profiles?select=racer_id%2Cname%2Cbranch&slow=250"), 200, "最初の要求の打ち切りが相乗りに及んだ");
assert.equal(count("slow=250"), 1);

// single()・件数の読みは応答の形が違うので、束に入れず、1回にまとめない
const shaped = await run(async () => {
  for (const headers of [{ accept: "application/vnd.pgrst.object+json" }, { prefer: "count=exact" }]) {
    await fetch(`${rest}/shaped`, { headers });
    await fetch(`${rest}/shaped`, { headers });
  }
});
assert.equal(shaped.reads.size, 0, "形の違う読みを束に入れた");
assert.equal(count("/shaped"), 4);

// 予想が0件の日は「レースが無い」（取得の失敗にしない）
globalThis.emptyDay = true;
const empty = await run(async () => {
  await fetch("/api/predictions/2026-01-09");
  throw Object.assign(new Error("x"), { code: "PREDICTIONS_FAILED" });
});
assert.equal(empty.error.code, "RACE_NOT_FOUND");

console.log("OK: 束の読みの層");
