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

  const svg = await chart.locator("svg.trc-svg").boundingBox();
  const dot = await chart.locator(".racer-run-top-dot").first().boundingBox();
  expect(dot.x).toBeGreaterThanOrEqual(svg.x);
  expect(dot.x + dot.width).toBeLessThanOrEqual(svg.x + svg.width);
  const tick = await chart.locator(".racer-run-top-tick").last().boundingBox();
  expect(tick.y + tick.height).toBeLessThanOrEqual(svg.y + svg.height + 1);
});
