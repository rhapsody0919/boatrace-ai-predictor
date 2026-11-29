import { test, expect } from "./fixtures.js";

/**
 * 逃げ成功時の3連単を、1着の艇ごとの 2着（行）×3着（列）のマスで出す（G4 T-04、部品 TrifectaGroups）。
 *   - マスに出現率と平均配当。10万円以上は「¥12.6万」。6回未満のマスは細字の灰で棒なし。出方の無い組は 0
 *   - 逃げの無い艇は空の箱を並べず1行にまとめる
 *   - 出現率ランキングは初めは畳む（開けば今までの表）
 * 集計の表は日次のバッチの値で録画に無いので、行を差し替える（losing-technique-share-bars.spec.js と同じ技法）。
 */
const rows = [
  [2, 3, 40, 20.0, 1530],
  [2, 4, 20, 10.0, 2410],
  [3, 2, 5, 2.5, 126000],
].map(([second_boat, third_boat, count_90days, probability, avg_payout]) => ({
  venue_code: 3, first_boat: 1, second_boat, third_boat, count_90days, probability, avg_payout,
  total_races: 200, last_updated: "2026-11-29",
}));

test.beforeEach(async ({ page }) => {
  await page.route("**/rest/v1/nige_outcome_distribution?*", (route) => route.fulfill({ json: rows }));
});

test("逃げ成功時: 2着×3着のマスに率と配当、少ないマスは棒なし、逃げの無い艇は1行", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/winning-technique?tab=nige");
  const chart = page.locator(".outcome-distribution-container");
  const grid = chart.locator("table.tfg");
  await expect(grid).toHaveCount(1, { timeout: 30000 });

  const big = grid.locator('td[title="1-2-3"]');
  await expect(big).toHaveAttribute("aria-label", "1-2-3 20.0% ¥1,530");
  await expect(big.locator(".tfg-bar")).toHaveCount(1);

  const few = grid.locator('td[title="1-3-2"]');
  await expect(few).toHaveClass(/tfg-cell--few/);
  await expect(few.locator(".tfg-payout")).toHaveText("¥12.6万");
  await expect(few.locator(".tfg-bar")).toHaveCount(0);

  await expect(grid.locator('td[title="1-5-6"]')).toHaveClass(/tfg-cell--zero/);
  await expect(chart.locator(".tfg-group-empty")).toHaveText(
    "2号艇・3号艇・4号艇・5号艇・6号艇の逃げ: 0レース",
  );

  await expect(chart.locator(".top-patterns-table")).toHaveCount(0);
  await chart.locator(".top-patterns-header .expand-button").click();
  await expect(chart.locator(".top-patterns-table")).toBeVisible();
});
