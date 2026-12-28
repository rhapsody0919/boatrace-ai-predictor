/**
 * verify-assets-no-spa-fallback.js - 実在しない /assets/* が index.html にならず、ブラウザに残らない 404 を返すことを固定する。
 *
 * 守るもの: vercel.json の headers は /assets/(.*) に1年 immutable を付ける。rewrites が /assets/ の取りこぼしも
 * /index.html に書き換えると、配備の切り替え中に無い main-*.js を求めた利用者が「JS の名前の HTML」を1年
 * ブラウザと CDN に残され、MIME type text/html で部品が読めず、キャッシュを消すまで同じ名前で失敗が続く（2026-12-18 に実害）。
 * headers の immutable は 404 にも付き、ブラウザはその 404 を取り直さない（12/28 に本番の応答と Chromium で確認）。
 * そこで無い /assets/* だけを /api/asset-missing（no-store の 404）へ向ける。rewrites はファイルがある URL には効かない。
 * 確かめ方: rewrites の source を実際の URL に当て（Vercel は source を先頭・末尾に固定した正規表現として扱う）、
 * 関数は手元の HTTP サーバーに載せて GET・HEAD で呼ぶ。外のネットワークにも DB にも接続しない。
 */
import { createServer } from "node:http";
import vercel from "../../vercel.json" with { type: "json" };
import assetMissing from "../../api/asset-missing.js";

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
  if (d !== "/api/asset-missing") failures.push(`${p} が ${d} に書き換わる（実在しない /assets/* は /api/asset-missing だけ）`);
}
for (const p of SPA_PATHS) {
  const d = rewriteDestination(rewrites, p);
  if (d !== "/index.html") failures.push(`${p} が /index.html に書き換わらない（SPA の経路が壊れる）`);
}
for (const p of API_PATHS) {
  const d = rewriteDestination(rewrites, p);
  if (d !== null) failures.push(`${p} が ${d} に書き換わる（/api/ は SPA に書き換えない）`);
}

// 実在するファイルの長いキャッシュは保つ（外すと Vercel の既定の max-age=0 になり、毎回の取り直しになる）
const assetHeader = (vercel.headers ?? []).find(({ source }) => source === "/assets/(.*)");
if (!assetHeader?.headers.some(({ key, value }) => key === "Cache-Control" && value.includes("immutable"))) {
  failures.push("/assets/(.*) の headers から immutable が消えている");
}

const server = createServer(assetMissing);
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
try {
  for (const method of ["GET", "HEAD"]) {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/assets/x.js`, { method });
    const body = await res.text();
    const type = res.headers.get("content-type") ?? "";
    const cache = res.headers.get("cache-control");
    if (res.status !== 404) failures.push(`${method} の状態が ${res.status}（404 にする）`);
    if (cache !== "no-store") failures.push(`${method} の Cache-Control が ${cache}（no-store にする）`);
    if (!type.startsWith("text/plain") || body.includes("<")) failures.push(`${method} の本文が HTML になっている（${type}）`);
  }
} finally {
  server.close();
}

if (failures.length > 0) {
  console.error("verify-assets-no-spa-fallback: 失敗");
  failures.forEach((f) => console.error(`  - ${f}`));
  process.exit(1);
}
console.log("verify-assets-no-spa-fallback: OK（無い /assets/* は no-store の 404、/api/* は書き換えず、他は /index.html）");
