#!/usr/bin/env node
/**
 * アナロジーの v16 の取得（analogyService.js の getV16）が、応答の前に同じ path を重ねて頼まれても fetch を1回だけ出すことを守る。
 * DB 接続は不要。fetch と supabaseClient を偽にして実物の getAnalogyFacts・getAnalogyScenario を呼ぶ。
 *
 *   - 応答の前の同じ path は1回の fetch にまとまり、同じ中身を返す
 *   - 違う path はまとめない
 *   - fresh（「更新」）は走っている取得に相乗りしない
 *   - 失敗は残さない（次の呼び出しで取り直す）
 */
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build as bundle } from "esbuild";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const out = await bundle({
  entryPoints: [path.join(ROOT, "src/services/analogyService.js")],
  bundle: true, write: false, platform: "node", format: "cjs", packages: "external",
  plugins: [{
    name: "offline-supabase",
    setup(b) {
      b.onResolve({ filter: /supabaseClient(?:\.js)?$/ }, () => ({ path: "supabase", namespace: "offline" }));
      b.onLoad({ filter: /.*/, namespace: "offline" }, () => ({
        contents: 'export const supabase = { from() { throw new Error("DB access forbidden"); } };',
      }));
    },
  }],
});
const m = { exports: {} };
new Function("require", "module", "exports", out.outputFiles[0].text)(createRequire(import.meta.url), m, m.exports);
const { getAnalogyFacts, getAnalogyScenario } = m.exports;

// 応答を手で返す偽の fetch
const calls = [];
globalThis.fetch = (url) => new Promise((resolve, reject) => { calls.push({ url, resolve, reject }); });
const ok = (body) => ({ ok: true, status: 200, json: async () => body });
const flush = () => new Promise((r) => setImmediate(r));

const failures = [];
const check = (cond, msg) => { if (!cond) failures.push(msg); };

// 1. 同じ path を応答の前に3回 → fetch は1回、3つとも同じ中身
{
  calls.length = 0;
  const ps = [getAnalogyFacts("R1", "racecard"), getAnalogyFacts("R1", "racecard"), getAnalogyFacts("R1", "racecard")];
  await flush();
  check(calls.length === 1, `同じ path の3回が fetch ${calls.length} 回（期待 1）`);
  calls.forEach((c) => c.resolve(ok({ status: "ok", n: 1 })));
  const bodies = await Promise.all(ps);
  check(bodies.every((b) => b?.n === 1), "まとめた呼び出しが同じ中身を返さない");
}

// 2. 違う path はまとめない
{
  calls.length = 0;
  const ps = [getAnalogyFacts("R2", "racecard"), getAnalogyFacts("R2", "exhibition")];
  await flush();
  check(calls.length === 2, `違う path の2回が fetch ${calls.length} 回（期待 2）`);
  calls.forEach((c) => c.resolve(ok({ status: "ok" })));
  await Promise.all(ps);
}

// 3. fresh は走っている取得に相乗りしない
{
  calls.length = 0;
  const a = getAnalogyScenario("R3", "VC", "racecard");
  const b = getAnalogyScenario("R3", "VC", "racecard", false, true);
  await flush();
  check(calls.length === 2, `fresh が相乗りした（fetch ${calls.length} 回、期待 2）`);
  calls.forEach((c) => c.resolve(ok({ status: "ok" })));
  await Promise.all([a, b]);
}

// 4. 失敗は残さない: 失敗の後の呼び出しは取り直す
{
  calls.length = 0;
  const a = getAnalogyFacts("R4", "racecard");
  const a2 = getAnalogyFacts("R4", "racecard");
  await flush();
  calls.forEach((c) => c.resolve({ ok: false, status: 500, json: async () => ({}) }));
  const failedFetches = calls.length;
  const r = await Promise.allSettled([a, a2]);
  check(r.every((x) => x.status === "rejected"), "失敗をまとめた呼び出しの両方へ返さない");
  const b = getAnalogyFacts("R4", "racecard");
  await flush();
  check(calls.length === failedFetches + 1, `失敗の後に取り直さない（fetch ${calls.length - failedFetches} 回、期待 1）`);
  calls.at(-1)?.resolve(ok({ status: "ok" }));
  await b;
}

if (failures.length > 0) {
  console.error("verify-analogy-v16-inflight: NG");
  failures.forEach((f) => console.error(`  - ${f}`));
  process.exit(1);
}
console.log("verify-analogy-v16-inflight: OK（同時の同じ path は1回・違う path と fresh は別・失敗は残さない）");
