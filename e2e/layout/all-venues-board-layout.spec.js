// 全国・全場の表（候補④）: 375・1024・1920px で横にはみ出さず、決まり手の7列の見出しがセルからあふれない
import { test, expect } from "../fixtures.js";

const rows = (n, make) => Array.from({ length: n }, (_, i) => make(i + 1));
const outcome = rows(24, (v) => ({ venue_code: v, first_boat: 1, second_boat: 2, third_boat: 3, count_90days: 60, total_races: 60, last_updated: "2026-12-04T03:30:00+00:00" }));
const technique = rows(24, (v) => ({ venue_code: v, winning_technique: "逃げ", race_count: 600, total_races: 600, period_to: "2026-12-03" }));

for (const width of [375, 1024, 1920]) {
  test(`全国・全場の表が ${width}px で横にはみ出さない`, async ({ page }) => {
    await page.route("**/rest/v1/outcome_distribution*", (r) => r.fulfill({ json: outcome }));
    await page.route("**/rest/v1/venue_technique_period_stats*", (r) => r.fulfill({ json: technique }));
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/winning-technique?tab=allvenues");
    await expect(page.locator(".avb-technique tbody tr")).toHaveCount(25, { timeout: 30_000 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const spill = await page.locator(".avb-technique thead th").evaluateAll((ths) =>
      ths.filter((th) => th.scrollWidth > th.clientWidth + 1).map((th) => th.textContent),
    );
    expect(spill).toEqual([]);
  });
}
