// 枠別タブから「決まり手傾向（全艇・直近90日）」の節を外した（オーナー 2026-12-15「枠は関係ないと思うので外したほうが良い」）。
// 同じ右の列の逃がし率のカードは残る。選手ページなど、ほかの画面の決まり手傾向は別の部品で、ここでは触らない
import { test, expect } from "./fixtures.js";

test.describe.configure({ timeout: 180_000 });

for (const width of [375, 1440]) {
  test(`枠別タブに決まり手傾向の節は無く、逃げのカードと逃がし率のカードは残る ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/race/2026-09-29-16-12?tab=waku");
    await expect(page.locator("[data-testid=nigashi-card]")).toBeVisible({ timeout: 40000 });
    await expect(page.getByRole("heading", { name: /決まり手傾向/ })).toHaveCount(0);
    await expect(page.locator(".race-waku-info-tab")).not.toContainText("決まり手傾向");
    await expect(page.locator(".race-waku-info-tab")).not.toContainText("縦線＝全国");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
