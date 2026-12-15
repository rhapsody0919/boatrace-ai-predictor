// 6艇のコース別成績で、想定コースへの進入が0走の行は「—」「0 ⚠」でなく文で出す（オーナー 2026-12-15「Aで進めて」）。
// 期別成績の行が無い（新人など）ときは「進入なし」と出さず、期別成績が無い旨を出す。
import { test, expect } from "./fixtures.js";

const terms = [
  [2025, 2, "2024-11-01", "2025-04-30", 35],
  [2026, 1, "2025-05-01", "2025-10-31", 30],
  [2026, 2, "2025-11-01", "2026-04-30", 37],
];
async function open(page, { noPeriods = false } = {}) {
  await page.route("**/rest/v1/racer_period_stats?*", (route) => route.fulfill({
    json: noPeriods ? [] : terms.map(([period_year, period_no, calc_from, calc_to, n]) => ({
      period_year, period_no, calc_from, calc_to, starts: 100,
      c1_entries: n, c1_p1: 20, c1_p2: 6, c1_p3: 4,
      c2_entries: 5, c2_p1: 1, c3_entries: 1, c3_p1: 1,
    })),
  }));
  await page.route("**/rest/v1/rpc/get_course_win_rate_baseline", (route) => route.fulfill({
    json: { terms: terms.map(([, , calc_from, calc_to]) => ({ calc_from, calc_to })),
      national: { 1: { winRate: 55.2 } },
      venue: { from: "2025-12-01", to: "2026-09-26", byCourse: { 1: { winRate: 52.0 } } } },
  }));
  await page.goto("/race/2026-09-27-02-11");
  await page.locator(".race-tabs-btn", { hasText: /^枠別情報$/ }).click();
}
for (const width of [375, 1440]) {
  test(`進入0走の行は最多のコースを添えた文で出す ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    const rows = page.locator(".six-boat-course tbody tr");
    await expect(rows).toHaveCount(6);
    // 4〜6号艇の想定コース（4〜6コース）は0走。全コース 120走のうち1コースが102走
    const row = rows.nth(3);
    await expect(row).toContainText("4コースで走った記録なし（直近3期）");
    await expect(row).toContainText("進入は1コースが最多（120走中102走）");
    await expect(row).not.toContainText("⚠");
    await expect(row.locator("td").last()).toHaveText("0");
    // 走数が30走以上なので、添えた行は本文の色（灰にしない）
    await expect(row.locator("small.is-few")).toHaveCount(0);
    // 0走でない行は今までどおり率を出す
    await expect(rows.nth(0)).toContainText("58.8");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
test("期別成績の行が無い選手は「進入なし」と出さない", async ({ page }) => {
  await open(page, { noPeriods: true });
  const rows = page.locator(".six-boat-course tbody tr");
  await expect(rows).toHaveCount(6);
  await expect(rows.nth(4)).toContainText("公式の期別成績がまだ無い（新人など）");
  await expect(rows.nth(4)).not.toContainText("走った記録なし");
  await expect(rows.nth(4).locator("td").last()).toHaveText("—");
});
