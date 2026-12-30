// レース詳細の束の口が、要求の Host などを書き換えられても、内部の合言葉を自分の host の外へ送らないことを守る
import assert from "node:assert/strict";

Object.assign(process.env, {
  VERCEL: "1",
  VERCEL_URL: "own-abc.vercel.app",
  VITE_SUPABASE_URL: "http://supabase.invalid",
  VITE_SUPABASE_ANON_KEY: "anon-dummy",
  INTERNAL_API_KEY: "internal-dummy",
});
const sent = [];
globalThis.fetch = async (input, init = {}) => {
  sent.push({ url: String(input), key: new Headers(init.headers).get("x-ryujin-internal-key") });
  return new Response("[]", { status: 500 });
};
console.log = console.warn = console.error = () => {};

const { default: handler } = await import("../../api/race-bundle.js");
const call = async (headers, race = "01") => {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end() {} };
  await handler({ method: "GET", url: `/api/race-bundle?race_id=2026-01-01-12-${race}&part=first`, headers }, res);
  return res.statusCode;
};

for (const headers of [
  { host: "evil.invalid" },
  { host: "www.boat-ai.jp.evil.invalid" },
  { host: "www.boat-ai.jp@evil.invalid" },
  { host: "localhost:3000" },
  { host: "other-abc.vercel.app" },
  { host: "evil.invalid", "x-forwarded-host": "www.boat-ai.jp" },
  {},
]) {
  assert.equal(await call(headers), 403, JSON.stringify(headers));
}
assert.deepEqual(sent, [], "自分でない host の要求で通信した");

// 自分の host なら、合言葉は自分の host にだけ付く。転送先の頭は使わない
// 失敗は数秒覚えるので、host ごとに別のレースを頼む
for (const [race, host] of [["02", "www.boat-ai.jp"], ["03", "own-abc.vercel.app"]]) {
  sent.length = 0;
  await call({ host, "x-forwarded-host": "evil.invalid" }, race);
  const keyed = sent.filter((s) => s.key !== null);
  assert.ok(keyed.length > 0, "予想を取りにいっていない");
  assert.ok(keyed.every((s) => s.url.startsWith(`https://${host}/api/predictions/`)), JSON.stringify(keyed));
  assert.ok(!sent.some((s) => s.url.includes("evil.invalid")));
}

process.stdout.write("OK: 束の口は合言葉を自分の host の外へ送らない\n");
process.exit(0);
