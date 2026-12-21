import { test, expect } from "./fixtures.js";

// 選手ページの PC（1440px 以上）は、読み込み中は幅 1100px・高さ約140px の1行だけで、読み終わると見出しが
// 広い幅（body.racer-pc-header）に変わり、ページが約670px 伸びた（CLS 0.12/0.08）。
// 読み込み中も、読み終わりと同じ幅・同じ高さの場所を取る
for (const width of [1440, 1920]) {
  test(`選手ページの読み込み中と読み終わりで、見出しの幅が変わらずページが画面の下まで届く ${width}px`, async ({ page }) => {
    const height = 900;
    await page.setViewportSize({ width, height });
    let release;
    const gate = new Promise((r) => (release = r));
    await page.route("**/rest/v1/racer_profiles*", async (route) => {
      await gate;
      await route.fallback();
    });
    await page.goto("/racer/4320");
    await expect(page.locator(".racer-profile-loading")).toBeVisible({ timeout: 30000 });
    const header = page.locator(".header-content");
    const loadingHeader = await header.boundingBox();
    const pageBox = await page.locator(".racer-profile-page").boundingBox();
    // 読み込み中のページが画面の下まで届いていないと、読み終わりに伸びた分が跳ねとして数えられる
    expect(pageBox.y + pageBox.height, "読み込み中のページの下端").toBeGreaterThanOrEqual(height);
    release();
    await expect(page.locator(".racer-profile-loading")).toHaveCount(0, { timeout: 30000 });
    await expect(page.locator(".racer-summary__line").first()).toBeVisible({ timeout: 30000 });
    const loadedHeader = await header.boundingBox();
    expect(Math.abs(loadedHeader.width - loadingHeader.width), `見出しの幅 ${loadingHeader.width} → ${loadedHeader.width}`).toBeLessThanOrEqual(1);
  });
}
