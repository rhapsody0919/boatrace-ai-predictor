#!/usr/bin/env node
/**
 * 推移の図（TrendChart）の右端の札が、値が図の下の方に集まっても図の中に収まり、重ならないことを守る。DB 接続は不要
 * （製品の部品を esbuild で束ね、作った点で静的に描いて SVG を調べる）。
 *
 * 札の縦の位置は推移の図に共通の endLabelLayout（2026-12-01 の共通の凡例）。以前の TrendChart は下へずらすだけで、
 * 6艇の最後の値が下端に集まると札が図の下（軸の文字の上）へはみ出した。
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRequire } from "node:module";
import { build as bundle } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { trendSeries } from "../../src/pure/racerTrendSeries.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const bundled = await bundle({
  stdin: {
    contents: 'export { default as TrendChart } from "./TrendChart.jsx";',
    resolveDir: path.join(ROOT, "src/components/race/basic-info"),
    loader: "js",
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
  packages: "external",
  jsx: "automatic",
  plugins: [
    {
      name: "offline",
      setup(b) {
        b.onResolve({ filter: /^react-i18next$/ }, () => ({
          path: "i18n",
          namespace: "offline",
        }));
        b.onLoad({ filter: /.*/, namespace: "offline" }, () => ({
          contents:
            "export const useTranslation = () => ({ t: (k, v = {}) => k === 'basicInfo.trend.gap' ? `${v.days}日あき` : k });",
        }));
      },
    },
  ],
});
const mod = { exports: {} };
new Function("require", "module", "exports", bundled.outputFiles[0].text)(
  createRequire(import.meta.url),
  mod,
  mod.exports,
);
const { TrendChart } = mod.exports;

const failures = [];
const check = (name, ok, detail = "") => {
  if (!ok) failures.push(`${name} ${detail}`);
};

const day = (n) =>
  new Date(Date.UTC(2026, 0, 1) + n * 86400000).toISOString().slice(0, 10);
// 艇 b の走。前半は速い ST、後半は全艇が遅い ST（下端に集まる）。艇ごとの差は 0.001 だけ
const runs = (b) =>
  Array.from({ length: 40 }, (_, i) => ({
    raceId: `${day(i)}-02-01`,
    boatNumber: 1,
    rank1: 3,
    rank2: 4,
    rank3: 5,
    startTiming: (i < 20 ? 0.05 : 0.3) + b / 1000,
  }));
const svg = renderToStaticMarkup(
  createElement(TrendChart, {
    seriesByBoat: new Map(
      [1, 2, 3, 4, 5, 6].map((b) => [b, trendSeries(runs(b), "avgSt")]),
    ),
    metric: "avgSt",
    selected: 1,
  }),
);

// 札の文字は y = 札の中心 + 4。図の高さ 240・上の余白 18・下の余白 34（trendChartGeom.js）
const H = 240;
const PAD_T = 18;
const PAD_B = 34;
const ys = [...svg.matchAll(/<text x="[\d.]+" y="([\d.]+)" class="trc-end"/g)]
  .map((m) => Number(m[1]) - 4)
  .sort((a, b) => a - b);
check("右端の札は6つ", ys.length === 6, JSON.stringify(ys));
check(
  "札は図の中（上の余白から下の余白まで）",
  ys.every((v) => v >= PAD_T && v <= H - PAD_B),
  JSON.stringify(ys),
);
check(
  "札は 16px 以上離れる",
  ys.every((v, i) => i === 0 || v - ys[i - 1] >= 16 - 1e-9),
  JSON.stringify(ys),
);

if (failures.length) {
  console.error("NG: 推移の図の右端の札\n  " + failures.join("\n  "));
  process.exit(1);
}
console.log("OK: 推移の図の右端の札は図に収まり、重ならない");
