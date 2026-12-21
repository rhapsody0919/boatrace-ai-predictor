#!/usr/bin/env node
/**
 * モーターの展示タイムの推移を、暦の日が続いた日（節）ごとの平均の点にまとめることを守る（R-141・T-13、オーナー 12/7「節の平均」）。
 *
 * 推移の元データ（exhibitionChartDataOf）が節の番号を持つこと、節の切れ目（日が空いたら別の節・展示の無い日も続きに数える・年をまたいでも続けば同じ節）、
 * 平均・日数・初日と最後の日・各日の値を、製品の関数を呼んで確かめる。DB・ネット不要
 */
import { exhibitionChartDataOf } from "../../src/pure/motorChartView.js";
import { exhibitionMeetPoints } from "../../src/pure/exhibitionMeetPoints.js";

const say = console.log.bind(console);
const failures = [];
const check = (label, ok) => {
  say(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures.push(label);
};
const near = (a, b) => Math.abs(a - b) < 1e-9;

const rows = exhibitionChartDataOf({
  trend: [
    { date: "2025-12-30", exhibition_time: 6.8 },
    { date: "2025-12-31", exhibition_time: 6.9 },
    { date: "2026-01-01", exhibition_time: null },
    { date: "2026-01-02", exhibition_time: 6.7 },
    { date: "2026-01-10", exhibition_time: 6.75 },
    { date: "2026-01-11", exhibition_time: 6.85 },
    { date: "2026-01-12", exhibition_time: 6.95 },
    { date: "2026-02-01", exhibition_time: 6.6 },
  ],
});
check(
  "元データ: 展示の無い日を落とし、MM-DD と節の番号を持つ（展示の無い 1/1 も走った日として続きに数える）",
  rows.length === 7 && rows[0].date === "12-30" && rows.map((r) => r.meet).join("") === "0001112",
);

const pts = exhibitionMeetPoints(rows);
check("節: 日が空いたら別の節（12/30〜1/2 は 1/1 の展示が無くても1つの節）", pts.map((p) => `${p.date}~${p.end}`).join(" ") === "12-30~01-02 01-10~01-12 02-01~02-01");
check("節: 値はその節の展示のある日の値の平均、n はその日数", near(pts[0].exhibition_time, 6.8) && pts[0].n === 3 && near(pts[1].exhibition_time, 6.85) && pts[1].n === 3 && pts[2].n === 1);
check("節: 各日の値を古い順に持つ（押したときの枠で見せる）", pts[1].days.map((d) => `${d.date}:${d.exhibition_time}`).join(" ") === "01-10:6.75 01-11:6.85 01-12:6.95");

const yearEnd = exhibitionMeetPoints(
  exhibitionChartDataOf({ trend: [{ date: "2025-12-31", exhibition_time: 6.8 }, { date: "2026-01-01", exhibition_time: 7.0 }] }),
);
check("節: 年をまたいでも日が続けば同じ節", yearEnd.length === 1 && yearEnd[0].n === 2 && near(yearEnd[0].exhibition_time, 6.9));
check("空: 日が無ければ点も無い", exhibitionMeetPoints([]).length === 0);

if (failures.length > 0) {
  console.error(`\n${failures.length} 件 NG`);
  process.exit(1);
}
say("\nすべて OK");
