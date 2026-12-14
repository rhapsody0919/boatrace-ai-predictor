#!/usr/bin/env node
/**
 * 推移の図（TrendChart）の右端の札が、値が図の下の方に集まっても図の中に収まり、重ならないことを守る。DB 接続は不要
 * （製品の部品を scripts/lib/renderJsx.js で jsdom に描き、作った走の記録で調べる）。
 *
 * 札の縦の位置は推移の図に共通の endLabelLayout（2026-12-01 の共通の凡例）。以前の TrendChart は下へずらすだけで、
 * 6艇の最後の値が下端に集まると札が図の下（軸の文字の上）へはみ出した（図の高さ 240 に対し 251）。
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderJsx } from "../lib/renderJsx.js";
import { trendSeries } from "../../src/pure/racerTrendSeries.js";
import { H, PAD } from "../../src/components/race/basic-info/trendChartGeom.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");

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

const { container } = await renderJsx(
  path.join(ROOT, "src/components/race/basic-info/TrendChart.jsx"),
  {
    seriesByBoat: new Map(
      [1, 2, 3, 4, 5, 6].map((b) => [b, trendSeries(runs(b), "avgSt")]),
    ),
    metric: "avgSt",
    selected: 1,
  },
);

// 札の文字は y = 札の中心 + 4
const labels = [...container.querySelectorAll("text.trc-end, text.tl-end-value")];
const ys = labels
  .map((el) => Number(el.getAttribute("y")) - 4)
  .sort((a, b) => a - b);
// 札の値の字（trendChartGeom.js の fmtValue）: 平均ST は小数2桁で、頭の 0 を残す（ST の .12 の書き方は走ごとの図だけ）
const texts = labels.map((el) => el.textContent);
const failures = [];
const check = (name, ok, detail = "") => {
  if (!ok) failures.push(`${name} ${detail}`);
};
check("右端の札は6つ", ys.length === 6, JSON.stringify(ys));
check(
  "札は図の中（上の余白から下の余白まで）",
  ys.every((v) => v >= PAD.t && v <= H - PAD.b),
  JSON.stringify(ys),
);
check(
  "札の値は平均ST の書き方（0.xx）",
  texts.length === 6 && texts.every((t) => /^0\.\d\d$/.test(t)),
  JSON.stringify(texts),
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
process.exit(0);
