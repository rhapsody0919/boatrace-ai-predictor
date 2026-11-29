import { test, expect } from "./fixtures.js";

// 今節タブの選んだ艇の小さな図（ST・展示）は、基準の破線より速い側を塗らない（plan.md §14「色は偶然の幅を超えた所だけ」、
// オーナー 2026-11-29「外してよい」）。破線と札は残す
test.describe("今節の小さな図に塗りを出さない", () => {
  test.slow();

  test("375px: ST・展示の図に破線と札があり、塗りの面は無い", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 900 });
    await page.goto("/race/2026-09-28-09-11");
    await page.locator(".race-tabs-btn", { hasText: "今節" }).click();
    const box = page.locator(".rmt-sparks");
    await expect(box.locator(".rmt-spark").first()).toBeVisible({
      timeout: 30000,
    });
    await expect(box.locator(".rmt-spark-ref").first()).toBeAttached();
    await expect(box.locator(".rmt-spark-ref-label").first()).toBeVisible();
    await expect(box.locator(".rmt-spark-gain")).toHaveCount(0);
    await expect(box.locator(".rmt-spark-refs path")).toHaveCount(0);
  });
});
