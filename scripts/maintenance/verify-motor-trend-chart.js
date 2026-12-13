#!/usr/bin/env node
/**
 * 6基のモーターの推移の線（src/components/analysis/MotorTrendChart.jsx）の描き方の検査。DB 接続は不要
 * （製品の部品を esbuild で束ね、作った点で静的に描いて SVG を調べる）。
 *
 * 守ること（オーナー 2026-11-25 承認のモック改訂2）:
 *   - 横は入れ替えの日から今日まで。左端に「M/D 入れ替え」、右端に「今日」。6基とも同じ横
 *   - 線は艇ごとに1本。選んだ艇だけ太線（3）。率なら選んだ艇だけ節の点を打ち、延ばした右端には打たない
 *   - 描き始める前の区間を塗る。「N走たまるまで描かない」の札は図に書かない（説明は見出しの「?」の中。plan.md §14、オーナー 2026-11-28）
 *   - 1号艇・2号艇・5号艇の線に縁
 *   - 右端の値は率なら小数1桁、展示タイムは小数2桁。展示タイムは小さいほど上で「↑速い」
 *   - 右端の札は図の上下からはみ出さない
 *   - 展示タイムのレース内の平均との差（exhibitionDiff）は、目盛りと右端の値に符号（−・+・±0.00）を付け、単位は秒差、小さいほど上。節ごとの点なので、選んだ艇に点を打つ
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRequire } from "node:module";
import { build as bundle } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PRODUCT = "src/components/analysis/MotorTrendChart.jsx";
const bundled = await bundle({
  stdin: {
    contents: `export { default as MotorTrendChart } from ${JSON.stringify(path.join(ROOT, PRODUCT))};`,
    resolveDir: ROOT,
    loader: "js",
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
  packages: "external",
  jsx: "automatic",
  // 札の部品（TrendLegend.jsx）が CSS を import する。見た目は調べないので空にする
  loader: { ".css": "empty" },
  plugins: [
    {
      name: "offline",
      setup(b) {
        b.onResolve({ filter: /^react-i18next$/ }, () => ({ path: "i18n", namespace: "offline" }));
        b.onLoad({ filter: /.*/, namespace: "offline" }, () => ({
          contents:
            "export const useTranslation = () => ({ t: (k, v = {}) => k.endsWith('.swapped') ? `${v.date} 入れ替え` : k.endsWith('.notYet') ? `${v.n}走たまるまで描かない` : k.endsWith('.today') ? '今日' : k.endsWith('.faster') ? '↑速い' : k });",
        }));
      },
    },
  ],
});
const mod = { exports: {} };
new Function("require", "module", "exports", bundled.outputFiles[0].text)(createRequire(import.meta.url), mod, mod.exports);
const { MotorTrendChart } = mod.exports;

const failures = [];
const check = (name, ok, detail = "") => { if (!ok) failures.push(`${name} ${detail}`); };

const day = (n) => new Date(Date.UTC(2026, 7, 6) + n * 86400000).toISOString().slice(0, 10);
const START = day(0);
const TODAY = day(110);
// 率: 艇ごとに 25 日目から8日ごとの節の点、右端は今日まで延ばす。艇 b の値は 28+2b 付近。6号艇だけ同じ値
const rateSeries = () =>
  new Map(
    [1, 2, 3, 4, 5, 6].map((b) => {
      const pts = [];
      for (let d = 25 + b; d < 110; d += 8) pts.push({ date: day(d), value: 28 + 2 * b + (d % 3), extended: false });
      pts.push({ ...pts[pts.length - 1], date: TODAY, extended: true });
      return [b, pts];
    }),
  );
const exSeries = () =>
  new Map([1, 2, 3, 4, 5, 6].map((b) => [b, Array.from({ length: 60 }, (_, i) => ({ date: day(40 + i), value: 6.7 + b / 100 }))]));
const svgOf = (seriesByBoat, metric, minRuns) =>
  renderToStaticMarkup(createElement(MotorTrendChart, { seriesByBoat, metric, selected: 3, generationStart: START, today: TODAY, minRuns }));

const rate = svgOf(rateSeries(), "top2Rate", 20);
const strokes = [...rate.matchAll(/<polyline class="trc-stroke"[^>]*stroke-width="([\d.]+)"/g)].map((m) => Number(m[1]));
check("線は6本", strokes.length === 6, String(strokes.length));
check("太線は1本（3）", strokes.filter((w) => w === 3).length === 1, JSON.stringify(strokes));
check("1・2・5号艇に縁", (rate.match(/class="trc-halo"/g) ?? []).length === 3);
const dots = (rate.match(/r="2.6"/g) ?? []).length;
const selPts = rateSeries().get(3).filter((p) => !p.extended).length;
check("率は選んだ艇だけ節の点（延ばした右端は打たない）", dots === selPts, `${dots}/${selPts}`);
check("左端に入れ替えの日", rate.includes("8/06 入れ替え"));
check("右端に今日", rate.includes(">今日<"));
check("描き始める前の区間を塗る", /class="mtc-before"/.test(rate));
check("描かない区間の札は図に書かない（説明は「?」へ）", !rate.includes("たまるまで描かない"));
check("率の右端は小数1桁", /class="tl-end-value"[^>]*>\d+\.\d</.test(rate));
const labelYs = [...rate.matchAll(/<text x="[\d.]+" y="([\d.]+)" class="tl-end-value"/g)].map((m) => Number(m[1]));
check("右端の札は図に収まる", labelYs.length === 6 && labelYs.every((v) => v >= 24 && v <= 250 - 36 + 4), JSON.stringify(labelYs));
const sorted = [...labelYs].sort((a, b) => a - b);
check("右端の札は重ならない", sorted.every((v, i) => i === 0 || v - sorted[i - 1] >= 16 - 1e-9), JSON.stringify(sorted));

const ex = svgOf(exSeries(), "exhibition", 24);
check("展示の右端は小数2桁", /class="tl-end-value"[^>]*>6\.\d\d</.test(ex));
check("展示は「↑速い」（描かない区間の札は書かない）", ex.includes("↑速い") && !ex.includes("たまるまで描かない"));
check("展示は点を打たない", !ex.includes('r="2.6"'));
// 艇ごとの右端の点の y（艇 b の展示は 6.7+b/100 なので、艇番が小さいほど速く上）
const endY = (b) => Number(ex.match(new RegExp(`trc-line-${b}"[\\s\\S]*?<circle cx="[\\d.]+" cy="([\\d.]+)" r="(?:3|4\\.5)"`))?.[1]);
const ends = [1, 2, 3, 4, 5, 6].map(endY);
check("展示は小さいほど上", ends.every((v, i) => i === 0 || v > ends[i - 1]), JSON.stringify(ends));

// 艇 b の差は (b-3.5)/100（1号艇が −0.025 で一番速い）
const diffSeries = new Map([1, 2, 3, 4, 5, 6].map((b) => [b, Array.from({ length: 60 }, (_, i) => ({ date: day(40 + i), value: (b - 3.5) / 100 }))]));
const dsvg = svgOf(diffSeries, "exhibitionDiff", 24);
const dEnds = [...dsvg.matchAll(/class="tl-end-value"[^>]*>([^<]+)</g)].map((m) => m[1]);
check("差の右端は符号つき2桁", dEnds.length === 6 && dEnds.every((v) => /^[−+]0\.\d\d$/.test(v)) && dEnds.includes("−0.03") && dEnds.includes("+0.03"), JSON.stringify(dEnds));
check("差の目盛りに ±0.00", dsvg.includes(">±0.00<"), dsvg.slice(0, 400));
check("差の単位は秒差", dsvg.includes("unitSecDiff"));
check("差も「↑速い」", dsvg.includes("↑速い"));
const dEndY = (b) => Number(dsvg.match(new RegExp(`trc-line-${b}"[\\s\\S]*?<circle cx="[\\d.]+" cy="([\\d.]+)" r="(?:3|4\\.5)"`))?.[1]);
const dys = [1, 2, 3, 4, 5, 6].map(dEndY);
check("差は小さいほど上", dys.every((v, i) => i === 0 || v > dys[i - 1]), JSON.stringify(dys));
check("差は選んだ艇だけ節の点を打つ（率と同じ）", (dsvg.match(/r="2.6"/g) ?? []).length === diffSeries.get(3).length);

if (failures.length > 0) {
  console.error("verify-motor-trend-chart: 失敗");
  failures.forEach((f) => console.error(`  - ${f}`));
  process.exit(1);
}
console.log("verify-motor-trend-chart: OK");
