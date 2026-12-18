import { test, expect } from "./fixtures.js";
const TAG = process.env.SHOT_TAG; // before | after
const KOJIMA_7R = "/winning-technique?tab=motor&venue_code=16&race_id=2026-09-30-16-07";
for (const [w, h] of [[375, 812], [1440, 900]]) for (const scheme of ["light", "dark"]) {
  test(`motor ${w} ${scheme}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(KOJIMA_7R);
    await page.locator(".motor-ranking-row").first().click({ timeout: 40000 });
    const grid = page.locator(".motor-waku-stats-grid");
    await expect(grid).toBeVisible({ timeout: 30000 });
    await page.waitForTimeout(500);
    await grid.screenshot({ path: `tmp-shots/motor-${TAG}-${w}-${scheme}.png` });
  });
}
