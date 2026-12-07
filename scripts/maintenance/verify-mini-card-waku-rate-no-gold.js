#!/usr/bin/env node
/**
 * ミニ出走表（一覧カード）の艇番1着率（直近1年）の行に金枠を付けず、率と 1着数/出走数 は出す（M 規則2、オーナー 2026-12-07）。
 * 違う艇番の率を横に並べて1位を取るので、金の94%が1号艇で「1号艇」の言い換えになる（docs/design/gold-best-of-six/result.md）。
 * 効き目を確かめた全国勝率の金は今のまま。行定義（buildIndicatorRows）を esbuild で読んで呼ぶ。DB・ネット不要
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRequire } from "node:module";
import { build as bundle } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");

// 製品の行定義（ミニ出走表の buildIndicatorRows）。この verify の場所からの相対パス
const ENTRY = "../../src/components/race/raceIndicators.jsx";

// DB を読むフック・サービスと訳は置き換え、行定義の本体は実物を使う
const bundled = await bundle({
  stdin: {
    contents: `export { buildIndicatorRows } from ${JSON.stringify(ENTRY)};`,
    resolveDir: path.dirname(fileURLToPath(import.meta.url)),
    loader: "js",
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
  packages: "external",
  jsx: "automatic",
  loader: { ".js": "jsx" },
  plugins: [{
    name: "offline",
    setup(b) {
      b.onResolve({ filter: /^react-i18next$/ }, () => ({ path: "translation", namespace: "offline" }));
      b.onResolve({ filter: /(?:use[A-Z][A-Za-z0-9_]*|analogyService|(?:^|\/)(?:core|[A-Za-z0-9_]*Queries)[A-Za-z0-9_]*)(?:\.js)?$/ },
        (args) => ({ path: args.path, namespace: "offline" }));
      b.onLoad({ filter: /.*/, namespace: "offline" }, (args) => ({
        contents: args.path === "translation"
          ? 'export const useTranslation = () => ({ t: (key) => key, i18n: { resolvedLanguage: "ja" } });'
          : 'export default new Proxy({}, { get: () => () => { throw new Error("DB access forbidden"); } });',
        loader: "js",
      }));
    },
  }],
});
const mod = { exports: {} };
new Function("require", "module", "exports", bundled.outputFiles[0].text)(createRequire(import.meta.url), mod, mod.exports);
const { buildIndicatorRows } = mod.exports;

// 1号艇の艇番1着率が一番高い（今までなら1号艇に金が付いた）。全国勝率は2号艇が一番
const waku = [[30, 52], [10, 50], [6, 48], [4, 45], [3, 40], [1, 38]];
const players = [1, 2, 3, 4, 5, 6].map((n) => ({ number: n, name: `選手${n}`, winRate: [6.1, 7.2, 5.5, 5.0, 4.8, 4.1][n - 1] }));
const analysis = {
  racerStats: players.map((p, i) => ({
    boatNumber: p.number,
    wakuRaceCounts: { [String(p.number)]: { wins: waku[i][0], total: waku[i][1] } },
  })),
};
const rows = buildIndicatorRows({ t: (key) => key, players, analysis, pending: {} });

const errors = [];
const waku1 = rows.find((r) => r.key === "courseRate");
if (!waku1) errors.push("ミニ出走表に艇番1着率の行が無い");
else {
  if (waku1.best?.size !== 0) errors.push(`艇番1着率に金が付いた: ${[...(waku1.best ?? [])].join()}`);
  const html = renderToStaticMarkup(createElement("div", null, waku1.render(players[0])));
  if (!html.includes("58%") || !html.includes("30/52")) errors.push(`艇番1着率の率・件数が出ない: ${html}`);
}
const win = rows.find((r) => r.key === "winRate");
const winBest = [...(win?.best ?? [])].join();
if (winBest !== "2") errors.push(`全国勝率の金が変わった: ${winBest}`);

if (errors.length > 0) {
  console.error(`❌ ミニ出走表の金:\n${errors.join("\n")}`);
  process.exit(1);
}
console.log("✅ ミニ出走表の艇番1着率に金を付けず率と件数は出し、全国勝率の金は今のまま");
