/**
 * verify-assets-no-spa-fallback.js - 実在しない /assets/* が SPA の index.html に書き換わらないことを固定する。
 *
 * 守るもの: vercel.json の headers は /assets/(.*) に1年 immutable を付ける。rewrites が /assets/ の取りこぼしも
 * /index.html に書き換えると、配備の切り替え中に無い main-*.js を求めた利用者が「JS の名前の HTML」を1年
 * ブラウザと CDN に残され、MIME type text/html で部品が読めず、キャッシュを消すまで同じ名前で失敗が続く（2026-12-18 に実害）。
 * 確かめ方: rewrites の source を実際の URL に当て（Vercel は source を先頭・末尾に固定した正規表現として扱う）、
 * /assets/ 配下は index.html に書き換わらず、SPA の経路と /api/ の扱いは変わらないことを見る。
 * ファイルを読むだけで、ネットワークにも DB にも接続しない。
 */
import { readFileSync } from "node:fs";

const vercel = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8"));

/** URL パスが当たる最初の rewrite の destination（無ければ null） */
export const rewriteDestination = (rewrites, pathname) => {
  for (const { source, destination } of rewrites) {
    if (new RegExp(`^${source}$`).test(pathname)) return destination;
  }
  return null;
};

const SPA_PATHS = [
  "/",
  "/race/2026-12-18-01-01",
  "/venue/1",
  "/en/race/2026-12-18-01-01",
  "/racer/4444",
  "/blog/some-article",
  "/today",
  "/assetsfoo",
];
const ASSET_PATHS = [
  "/assets/main-doesnotexist.js",
  "/assets/index-AbC123.css",
  "/assets/chunk/deep/x.js",
  "/assets/",
];
const API_PATHS = ["/api/cron/result", "/api/bot-page/race/2026-12-18-01-01"];

const failures = [];
const rewrites = vercel.rewrites ?? [];
for (const p of ASSET_PATHS) {
  const d = rewriteDestination(rewrites, p);
  if (d !== null) failures.push(`${p} が ${d} に書き換わる（実在しない /assets/* は 404 のままにする）`);
}
for (const p of SPA_PATHS) {
  const d = rewriteDestination(rewrites, p);
  if (d !== "/index.html") failures.push(`${p} が /index.html に書き換わらない（SPA の経路が壊れる）`);
}
for (const p of API_PATHS) {
  const d = rewriteDestination(rewrites, p);
  if (d !== null) failures.push(`${p} が ${d} に書き換わる（/api/ は SPA に書き換えない）`);
}

if (failures.length > 0) {
  console.error("verify-assets-no-spa-fallback: 失敗");
  failures.forEach((f) => console.error(`  - ${f}`));
  process.exit(1);
}
console.log("verify-assets-no-spa-fallback: OK（/assets/* と /api/* は SPA に書き換えず、他は /index.html）");
