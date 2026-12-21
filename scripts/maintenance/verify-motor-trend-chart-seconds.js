#!/usr/bin/env node
/**
 * 推移の図の共通の形（MotorRateTrendChart）が、秒の値（展示タイム）を上ほど速い向き・行ごとの点・2桁で描けることと、率の図の既定の描き方を変えないことを守る（R-141・T-13、オーナー 12/7）。
 *
 * 部品を ja の訳で描き、目盛りの並び（小さい値ほど上）・いちばん上の目盛りの単位・同じ値の続く日も点を残すこと・
 * 図の下の枠の見出しと値の桁と単位・右端の値の桁、箱の幅いっぱいに描くこと・余白・枠の下の詳しい1行を確かめる。
 * 率の既定（節ごとの点・いちばん上に %・1桁・幅 340 で最大 480px）も確かめる。
 */
import { drawPart } from "./verifyData/motor-tab-readability-render.js";
import { monthTickIndexes } from "../../src/pure/motorRateTrendView.js";

// 製品の図の部品（この verify の場所からの相対パス）。drawPart は src/ からの相対で受ける
const CHART_SRC = "../../src/components/analysis/MotorRateTrendChart.jsx";
const chart = CHART_SRC.replace("../../src/", "");

const say = console.log.bind(console);
const failures = [];
const check = (label, ok) => {
  say(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures.push(label);
};

const read = (c) => {
  const ticks = [...c.querySelectorAll(".mrt-y")];
  return {
    tickValues: ticks.map((el) => el.getAttribute("data-tick")),
    tickTexts: ticks.map((el) => el.textContent),
    tickYs: ticks.map((el) => Number(el.getAttribute("y"))),
    dates: [...c.querySelectorAll(".mrt-pt")].map((el) => el.getAttribute("data-date")),
    frameLabel: c.querySelector(".mrt-pick-label")?.textContent ?? null,
    frameValues: [...c.querySelectorAll(".tl-pick-values b")].map((el) => el.textContent),
    endValues: [...c.querySelectorAll(".mrt-end-value")].map((el) => el.textContent),
    xLabels: [...c.querySelectorAll(".mrt-x")].map((el) => el.textContent),
    dots: c.querySelectorAll(".mrt-line circle").length,
  };
};

// 展示タイム: 10-05 と 10-09 は同じ 6.80（節ごとにまとめると落ちる）
const sec = await drawPart(
  chart,
  {
    data: [
      { date: "10-01", exhibition_time: 6.75 },
      { date: "10-05", exhibition_time: 6.8 },
      { date: "10-09", exhibition_time: 6.8 },
      { date: "10-12", exhibition_time: 6.92 },
    ],
    series: [{ key: "exhibition_time", name: "展示", color: "var(--brand-accent-primary)" }],
    ariaLabel: "展示タイムの推移",
    axis: { lo: 6.6, hi: 7, ticks: [6.6, 6.8, 7] },
    reversed: true,
    everyRow: true,
    digits: 2,
    tickDigits: 2,
    unit: "秒",
    tickUnit: "",
    frameLabel: (date) => `${date} の展示タイム`,
  },
  read,
);
check("秒: 目盛りは渡した軸を2桁で全部出す", sec.tickValues.join("/") === "6.60/6.80/7.00");
check("秒: 小さい値（速い）ほど上に描く", sec.tickYs[0] < sec.tickYs[1] && sec.tickYs[1] < sec.tickYs[2]);
check("秒: 目盛りに % を付けない", sec.tickTexts.every((x) => !x.includes("%")));
check("秒: 同じ値が続く日も点を残す（行ごと）", sec.dates.join("/") === "10-01/10-05/10-09/10-12");
check("秒: 図の下の枠は渡した見出しで、最新の日の値を2桁と単位で出す", sec.frameLabel === "10/12 の展示タイム" && sec.frameValues.join("/") === "6.92秒");
check("秒: 右端の値は2桁", sec.endValues.join("/") === "6.92");
check("秒: 日ごとの点には丸を打たず、最新の点だけ丸", sec.dots === 1);

// 日ごとの点の横軸の目盛りは月の変わり目（近すぎる目盛りは落とす）
const months = await drawPart(
  chart,
  {
    data: ["10-01", "10-20", "11-02", "11-03", "12-10", "01-05", "01-06", "02-01"].map((date, i) => ({ date, exhibition_time: 6.8 + i / 100 })),
    series: [{ key: "exhibition_time", name: "展示", color: "var(--brand-accent-primary)" }],
    ariaLabel: "展示タイムの推移",
    axis: { lo: 6.6, hi: 7, ticks: [6.6, 6.8, 7] },
    reversed: true,
    everyRow: true,
    digits: 2,
    tickDigits: 2,
  },
  read,
);
// 8点を幅 240 に並べると隣は約34。12/10 の次の 1/5 は近すぎて落とし、年をまたいだ 2/1 は打つ
check("秒: 横軸の目盛りは月の変わった最初の点で、前の目盛りに近すぎる月は落とす（年をまたいでも）", months.xLabels.join(" ") === "10/1 11/2 12/10 2/1");
check(
  "月の目盛りの番号: 先頭は必ず打ち、月の変わり目だけ、近すぎる目盛りは落とす（部品の外の計算）",
  monthTickIndexes(["10-01", "10-20", "11-02", "11-30", "12-01"], [0, 10, 50, 60, 70], 40).join(",") === "0,2" &&
    monthTickIndexes(["10-01", "11-01", "12-01"], [0, 40, 80], 40).join(",") === "0,1,2" &&
    monthTickIndexes(["01-05"], [0], 40).join(",") === "0",
);

// 箱の幅いっぱい（fitWidth）: 箱が 900px なら viewBox の幅も 900（文字の大きさを変えずに広げる）。右端の値・枠の下の1行・目盛りの単位
const RealRO = globalThis.ResizeObserver;
globalThis.ResizeObserver = class {
  constructor(cb) {
    this.cb = cb;
  }
  observe() {
    this.cb([{ contentRect: { width: 900 } }]);
  }
  disconnect() {}
};
const wide = await drawPart(
  chart,
  {
    data: [
      { date: "09-01", exhibition_time: 6.8, days: "9/1 6.80" },
      { date: "09-10", exhibition_time: 6.71, days: "9/10 6.70・9/11 6.72" },
    ],
    series: [{ key: "exhibition_time", name: "展示", color: "var(--brand-accent-primary)" }],
    ariaLabel: "展示タイムの推移",
    axis: { lo: 6.6, hi: 7, ticks: [6.6, 6.8, 7] },
    reversed: true,
    everyRow: true,
    digits: 2,
    tickDigits: 2,
    unit: "秒",
    tickUnit: "秒",
    endUnit: "秒",
    left: 42,
    right: 80,
    fitWidth: true,
    frameLabel: (date, point) => `${date} の節（${point.days.split("・").length}日）`,
    frameDetail: (point) => point.days,
  },
  (c) => ({
    ...read(c),
    viewBox: c.querySelector(".mrt-svg")?.getAttribute("viewBox"),
    boxStyle: c.querySelector(".mrt")?.getAttribute("style") ?? "",
    detail: c.querySelector(".mrt-pick-detail")?.textContent ?? null,
    firstX: Number(c.querySelector(".mrt-pt")?.getAttribute("data-x")),
  }),
);
globalThis.ResizeObserver = RealRO;
check("全幅: 箱の幅に viewBox の幅を合わせ、幅の上限を付けない", wide.viewBox === "0 0 900 200" && !wide.boxStyle.includes("max-width"));
check("全幅: 左の余白を渡した幅にする（最初の点は左の余白の位置）", wide.firstX === 42);
check("秒: いちばん上（速い側）の目盛りと右端の値に単位を付ける", wide.tickTexts[0] === "6.60秒" && wide.tickTexts.filter((x) => x.includes("秒")).length === 1 && wide.endValues.join("/") === "6.71秒");
check("枠: 見出しは点を受け取って作り、値の下に点の詳しい1行を出す", wide.frameLabel === "9/10 の節（2日）" && wide.detail === "9/10 6.70・9/11 6.72");

// 率（既定）: 節の途中の同じ値の日は落とし、いちばん上の目盛りに %、値は1桁
const rate = await drawPart(
  chart,
  {
    data: [
      { date: "10-01", motor_2rate: 30, motor_3rate: 50 },
      { date: "10-02", motor_2rate: 30, motor_3rate: 50 },
      { date: "10-05", motor_2rate: 35, motor_3rate: 55 },
    ],
    series: [
      { key: "motor_3rate", name: "3連率", color: "var(--ryujin-silver-500)" },
      { key: "motor_2rate", name: "2連率", color: "var(--brand-accent-primary)" },
    ],
    ariaLabel: "率の推移",
  },
  (c) => ({
    ...read(c),
    viewBox: c.querySelector(".mrt-svg")?.getAttribute("viewBox"),
    boxStyle: c.querySelector(".mrt")?.getAttribute("style") ?? "",
    detail: c.querySelector(".mrt-pick-detail")?.textContent ?? null,
  }),
);
check("率: 値の変わらない日を落とし、節ごとに点", rate.dates.join("/") === "10-01/10-05");
check("率: 大きい値ほど上に描き、いちばん上の目盛りにだけ % を付ける", rate.tickYs.every((y, i) => i === 0 || y < rate.tickYs[i - 1]) && rate.tickTexts.filter((x) => x.endsWith("%")).length === 1 && rate.tickTexts[rate.tickTexts.length - 1].endsWith("%"));
check("率: 枠の値は1桁と %", rate.frameValues.join("/") === "55.0%/35.0%");
check("率: 横軸の目盛りは先頭と最新（節ごと）で、節の点に丸", rate.xLabels.join(" ") === "10/1 10/5" && rate.dots === 4);
check("率: 既定は幅 340 で最大 480px、枠の下の1行は出さない", rate.viewBox === "0 0 340 200" && rate.boxStyle.includes("max-width: 480px") && rate.detail === null);

if (failures.length > 0) {
  console.error(`\n${failures.length} 件 NG`);
  process.exit(1);
}
say("\nすべて OK");
