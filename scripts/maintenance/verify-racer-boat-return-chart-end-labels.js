#!/usr/bin/env node
/**
 * 選手ページの枠番別回収率の推移（RacerBoatReturnChart）の右端の札（単勝・複勝の最後の値）が、2つの値が近くても
 * 重ならず図の中に収まり、推移の図に共通の凡例の形（.tl-end・.tl-leader、endLabelLayout）で描かれることを守る。DB 接続は不要
 * （製品の部品を scripts/lib/renderJsx.js で jsdom に描く）。以前は自前の ±7px のずらしで、図の下端では収まる保証が無かった。
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderJsx } from "../lib/renderJsx.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SVG_H = 224;
const PAD_B = 42;

const points = (win, place) =>
  Array.from({ length: 5 }, (_, i) => ({
    raceId: `2026-01-0${i + 1}-02-01`,
    n: i + 1,
    date: `01/0${i + 1}`,
    win: i === 4 ? win : 100,
    place: i === 4 ? place : 100,
  }));

const failures = [];
const check = (name, ok, detail = "") => {
  if (!ok) failures.push(`${name} ${detail}`);
};

for (const [name, win, place] of [
  ["離れた値", 180, 90],
  ["近い値", 100, 101],
  ["下端に集まる値", 3, 2],
]) {
  const { container } = await renderJsx(
    path.join(ROOT, "src/components/racer/RacerBoatReturnChart.jsx"),
    { points: points(win, place) },
  );
  const texts = [...container.querySelectorAll("g.tl-end text.tl-end-value")];
  const ys = texts.map((el) => Number(el.getAttribute("y")) - 4).sort((a, b) => a - b);
  check(`${name}: 札は単勝・複勝の2つ`, texts.length === 2, String(texts.length));
  check(
    `${name}: 札は 14px 以上離れる`,
    ys.length === 2 && ys[1] - ys[0] >= 14 - 1e-9,
    JSON.stringify(ys),
  );
  check(
    `${name}: 札は図の下の余白の線より上`,
    ys.every((v) => v <= SVG_H - PAD_B),
    JSON.stringify(ys),
  );
  check(
    `${name}: 札の文字は 単勝 / 複勝 の書き方`,
    texts.every((t) => /^(単勝|複勝) [\d,]+%$/.test(t.textContent)),
    JSON.stringify(texts.map((t) => t.textContent)),
  );
}

if (failures.length) {
  console.error("NG: 枠番別回収率の推移の右端の札\n  " + failures.join("\n  "));
  process.exit(1);
}
console.log("OK: 枠番別回収率の推移の右端の札は重ならず図に収まる");
process.exit(0);
