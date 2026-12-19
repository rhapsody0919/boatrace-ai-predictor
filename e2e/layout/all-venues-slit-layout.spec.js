// 全国・全場の表のスリット隊形×コース（候補④ 段3）: 375・1024・1920px で横にはみ出さず、6コースの列と隊形の見出しのセルから
// 字があふれず、切り替えのボタンが押せる高さ（44px）を持つ
import { test, expect } from "../fixtures.js";

const six = (n) => [n, n, n, n, n, n];
// 桁の多い値（100.0・−14.0 と4桁の件数）で幅を見る
const board = {
  window_from: "2019-04-01",
  window_to: "2026-12-03",
  days_expected: 2804,
  days_counted: 2804,
  days_inconsistent: 0,
  venue_days: 60000,
  rule_versions: [1],
  forms: ["all", "flat", "wall", "d2", "d3", "kado", "d1", "dash"].map((form, i) => ({
    form,
    races: form === "all" ? 398587 : 40000 + i,
    first: form === "d1" ? [16000, 9000, 6000, 4000, 3000, 2000] : six(form === "all" ? 398587 / 6 : 6667),
    top2: six(form === "all" ? 398587 / 3 : 13334),
    top3: six(form === "all" ? 398587 / 2 : 20000),
  })),
};

for (const width of [375, 1024, 1920]) {
  test(`スリット隊形×コースが ${width}px で横にはみ出さない`, async ({ page }) => {
    await page.route("**/rest/v1/rpc/get_slit_course_board*", (r) => r.fulfill({ json: board }));
    await page.route("**/rest/v1/outcome_distribution*", (r) => r.fulfill({ json: [] }));
    await page.route("**/rest/v1/venue_technique_period_stats*", (r) => r.fulfill({ json: [] }));
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/winning-technique?tab=allvenues");
    await expect(page.locator(".avb-slit tbody tr")).toHaveCount(8, { timeout: 30_000 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const spill = await page.locator(".avb-slit th, .avb-slit td").evaluateAll((cells) =>
      cells.filter((c) => c.scrollWidth > c.clientWidth + 1).map((c) => c.textContent),
    );
    expect(spill).toEqual([]);
    const heights = await page.locator(".avb-slit-toggle button").evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect().height));
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
  });
}
