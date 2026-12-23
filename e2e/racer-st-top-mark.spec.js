import { test, expect } from "./fixtures.js";

// 選手ページのSTの推移に、トップST（6艇で一番速い ST）だった走の金の印を出す（オーナー承認 2026-12-10 のモック v5）。
// 凡例の「トップST N回」と、図の金の点・図の下の帯の金の縦線の数がそろう。点と線は図の中に収まる
test("STの推移: トップSTの走に金の点と帯の線を出し、凡例の回数とそろう", async ({ page }) => {
  await page.goto("/racer/4320", { waitUntil: "domcontentloaded" });
  const chart = page.locator(".racer-st-trend");
  await expect(chart.locator(".racer-st-top-legend")).toBeVisible({ timeout: 30000 });
  const legend = await chart.locator(".racer-st-top-legend").innerText();
  const count = Number(legend.match(/トップST (\d+)回/)[1]);
  expect(count).toBeGreaterThan(0);

  await expect(chart.locator(".racer-run-top-dot")).toHaveCount(count);
  await expect(chart.locator(".racer-run-top-tick")).toHaveCount(count);

  // 図は幅が決まる（リサイズ・再描画）まで点と線の位置が動くので、落ち着くまで同じ条件を見直す
  await expect
    .poll(async () => {
      const svg = await chart.locator("svg.trc-svg").boundingBox();
      const dot = await chart.locator(".racer-run-top-dot").first().boundingBox();
      const tick = await chart.locator(".racer-run-top-tick").last().boundingBox();
      if (!svg || !dot || !tick) return "未描画";
      if (dot.x < svg.x) return "点が図の左の外";
      if (dot.x + dot.width > svg.x + svg.width) return "点が図の右の外";
      if (tick.y + tick.height > svg.y + svg.height + 1) return "線が図の下の外";
      return "収まる";
    })
    .toBe("収まる");
});
