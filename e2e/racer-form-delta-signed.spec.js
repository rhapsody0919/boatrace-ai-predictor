import { test, expect } from "./fixtures.js";

// 選手ページの「全国勝率（約90日前との差）」の差は符号つきの数字だけで出し、↑↓ と緑・赤を付けない
// （plan.md §14、部品 P-19、オーナー 2026-12-06）。3941 は約90日前の値がある
test("全国勝率（約90日前との差）の差は符号つきの数字で、矢印と上下の色を付けない", async ({ page }) => {
  await page.goto("/racer/3941");
  const card = page
    .locator(".racer-stat-card")
    .filter({ has: page.locator("h3", { hasText: "全国勝率（約90日前との差）" }) })
    .first();
  const delta = card.locator(".racer-stat-delta");
  await expect(delta).toHaveText(/^[+\-−±]?\d+\.\d{2}$/, { timeout: 25000 });
  await expect(card).not.toContainText(/[↑↓→]/);
  await expect(card.locator(".racer-stat-delta-up, .racer-stat-delta-down")).toHaveCount(0);
  await expect(card).toContainText("約90日前:");
});
