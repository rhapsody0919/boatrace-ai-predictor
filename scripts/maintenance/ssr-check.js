#!/usr/bin/env node
/**
 * ページが SSR にできるかを調べ、できない所を全部まとめて出す（本番には繋がない。読みは全部空）。
 * 使い方: node scripts/maintenance/ssr-check.js /venue/12 /today [--at 2026-12-05T18:15:00+09:00] [--json 出力.json]
 */
import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { checkPages } from "../lib/ssrCheck.js";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { at: { type: "string" }, json: { type: "string" } } });
if (positionals.length === 0) throw new Error("ページのパスを渡す（例: /venue/12）");

const out = console.log;
// 画面のログで結果が埋まらないようにする
console.log = console.info = console.warn = console.error = () => {};
const results = await checkPages(positionals, values.at ? { now: Date.parse(values.at) } : {});
if (values.json) await writeFile(values.json, JSON.stringify(results, null, 2));

for (const { url, html, failures, hydratable, lazyBypass, mismatches, baked } of results) {
  out(`\n=== ${url}（HTML ${html.length}字）\n① Node で描いて落ちる所: ${failures.length}${failures.length ? "（落ちた部品の下は、直すまで見えない）" : ""}`);
  for (const f of failures) out(`  - ${f.component} ${f.at ?? ""}: ${f.message}`);
  out(hydratable ? `② hydrate の食い違い${lazyBypass ? "（lazyPage を直した前提）" : ""}: ${mismatches.length}` : "② hydrate: ① を直すまで調べない");
  for (const m of mismatches) out(`  - ${m.components.join(" < ")} ${m.at ?? ""} [${m.devices.join("・")}]: ${m.message.slice(0, 90)} ${m.diff.join(" / ")}`);
  out(`③ 焼き込み: ${baked.length}`);
  for (const b of baked) out(`  - ${b.kind}: ${b.detail}`);
}
process.exit(0);
