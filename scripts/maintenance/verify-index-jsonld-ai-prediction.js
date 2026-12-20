#!/usr/bin/env node
/**
 * index.html の JSON-LD（WebSite・SoftwareApplication）の description が AI予想に触れ、保証・的中・回収の語を含まないことを見る
 * （2026-12-20。検索の説明に AI予想の中身を出す手当て）。index.html を読むだけで、ネットワーク・DB に依らない。
 */
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf-8");
const fail = (msg) => { console.error(`NG: ${msg}`); process.exitCode = 1; };
const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
const pick = (type) => blocks.find((b) => b["@type"] === type)?.description ?? "";

for (const type of ["WebSite", "SoftwareApplication"]) {
  const d = pick(type);
  if (!d.includes("AI予想（着順の見込み・外枠アラート・イン崩れ注意度）")) fail(`${type} の description が AI予想の中身に触れる`);
  if (!d.includes("データ分析サービス")) fail(`${type} の description にデータ分析サービスの説明が残る`);
  if (/保証|的中|回収|必ず|競艇/.test(d)) fail(`${type} の description に書かない語`);
}
if (!process.exitCode) console.log("OK: JSON-LD の description は AI予想の中身に触れ、禁止の語なし");
