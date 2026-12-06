// 全国・全場の表の「全場の決まり手」は直近1年（period_days=365）を読み、札も「直近1年」（definition-unify Q2、E-25）。
// 出目の表は直近90日のまま。値は page.route で差す
import { test, expect } from "./fixtures.js";

test.describe.configure({ timeout: 120_000 });

const outcomeRows = [];
for (let v = 1; v <= 24; v += 1) {
  outcomeRows.push({ venue_code: v, first_boat: 1, second_boat: 2, third_boat: 3, count_90days: 60, total_races: 120, last_updated: "2026-12-04T03:30:00+00:00" });
}
const techniqueRows = [];
for (let v = 1; v <= 24; v += 1) {
  for (const [t, k] of Object.entries({ 逃げ: 330, まくり: 70, 差し: 70, まくり差し: 70, 抜き: 55, 恵まれ: 5 })) {
    techniqueRows.push({ venue_code: v, winning_technique: t, race_count: k, total_races: 600, period_to: "2026-12-03" });
  }
}

test("全場の決まり手は直近1年を読み、札は「直近1年」、出目の札は「直近90日」のまま", async ({ page }) => {
  const periods = [];
  await page.route("**/rest/v1/outcome_distribution*", (route) => route.fulfill({ json: outcomeRows }));
  await page.route("**/rest/v1/venue_technique_period_stats*", (route) => {
    periods.push(new URL(route.request().url()).searchParams.get("period_days"));
    return route.fulfill({ json: techniqueRows });
  });
  await page.goto("/winning-technique?tab=allvenues&venue_code=4");
  await expect(page.locator(".avb-technique tbody tr")).toHaveCount(25, { timeout: 30_000 });
  expect(periods).toContain("eq.365");
  expect(periods).not.toContain("eq.90");
  await expect(page.locator("#avb-technique .avb-chip")).toContainText("直近1年・24会場");
  await expect(page.locator("#avb-outcome .avb-chip")).toContainText("直近90日・24会場");
});
