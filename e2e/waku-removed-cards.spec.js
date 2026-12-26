// 枠別タブから「決まり手傾向（全艇・直近90日）」の節を外した（オーナー 2026-12-15「枠は関係ないと思うので外したほうが良い」）。
// 日本語の画面では、まくられ・差されと逃がし率のカードも外した（コース別の決まり手の表と重なる、オーナー 2026-12-26）。
// 決まり手の表・逃げのカード・展開の材料は残る。選手ページなど、ほかの画面の決まり手傾向は別の部品で、ここでは触らない
import { test, expect } from "./fixtures.js";

test.describe.configure({ timeout: 180_000 });

for (const width of [375, 1440]) {
  test(`枠別タブに決まり手傾向の節・まくられ差され・逃がし率のカードは無く、表と逃げのカードは残る ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/race/2026-09-29-16-12?tab=waku");
    await expect(page.getByTestId("course-kimarite")).toBeVisible({ timeout: 40000 });
    await expect(page.locator(".rwit-lower .nsc-card")).toBeVisible({ timeout: 40000 });
    await expect(page.getByTestId("tenkai-materials")).toBeVisible({ timeout: 40000 });
    await expect(page.locator("[data-testid=nigashi-card], [data-testid=course1-loss]")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /決まり手傾向/ })).toHaveCount(0);
    await expect(page.locator(".race-waku-info-tab")).not.toContainText("決まり手傾向");
    await expect(page.locator(".race-waku-info-tab")).not.toContainText("縦線＝全国");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
