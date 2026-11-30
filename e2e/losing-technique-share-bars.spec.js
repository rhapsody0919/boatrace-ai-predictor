import { test, expect } from "./fixtures.js";

/**
 * 負け決まり手の横の100%積み上げ（G4 T-03、決まり手 T-02 と同じ部品 TechniqueShareBars）。
 *   - 行の札に、その枠が1着を逃した走数（内訳の母数）を出す「1号艇 312走」
 *   - 件数の表は畳む。読み方の文（「1号艇は負ける時、差される割合が高い」等）は画面に書かず「?」へ
 *   - 棒は PC でも 720px まで（1行1艇の棒を間延びさせない）
 * 集計の表は日次のバッチの値で録画に無いので、行を差し替える（winning-technique-official-order.spec.js と同じ技法）。
 */
const rows = [
  [1, "まくり", 141, 312],
  [1, "差し", 69, 312],
  [1, "まくり差し", 59, 312],
  [1, "抜き", 36, 312],
  [1, "恵まれ", 7, 312],
  [2, "逃げ", 246, 491],
  [2, "まくり", 108, 491],
  [2, "差し", 137, 491],
].map(([boat_number, losing_technique, count_90days, total]) => ({
  venue_code: 3, boat_number, losing_technique, count_90days, total_losses_90days: total,
  percentage: (count_90days / total) * 100, last_updated: "2026-11-29",
}));

test.beforeEach(async ({ page }) => {
  await page.route("**/rest/v1/losing_technique_stats?*", (route) => route.fulfill({ json: rows }));
});

test("負け決まり手: 行の札に負けた走数、表は畳み、読み方は「?」へ", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/winning-technique?tab=losing");
  const chart = page.locator(".winning-technique-container");
  await expect(chart.locator(".recharts-yAxis-tick-labels text").first()).toHaveText("1号艇 312走", { timeout: 30000 });
  await expect(chart.locator(".recharts-yAxis-tick-labels text").nth(1)).toHaveText("2号艇 491走");
  // 横の積み上げ（縦の軸に艇）。棒の中は割合（1号艇のまくり 141/312=45%）
  await expect(chart.locator(".recharts-label-list text", { hasText: "45%" })).toHaveCount(1);
  // 375px でも横軸の目盛りは6つとも出る
  await expect(chart.locator(".recharts-xAxis-tick-labels text")).toHaveCount(6);

  await expect(chart.locator("details.wt-table-details")).not.toHaveAttribute("open", "");
  await expect(chart.locator(".winning-technique-table")).toBeHidden();
  await expect(chart).not.toContainText("傾向が読み取れます");
  await expect(chart.locator(".wt-base .term-hint__button")).toHaveCount(1);
});

test("負け決まり手: PC でも棒は 720px まで", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/winning-technique?tab=losing");
  const bars = page.locator(".winning-technique-container .wt-share-bars");
  await expect(bars).toBeVisible({ timeout: 30000 });
  const box = await bars.boundingBox();
  expect(box.width).toBeLessThanOrEqual(720);
});
