import { test, expect } from "./fixtures.js";

// 会場ページ（PC 幅）で、読み込みの途中に出走表の一覧・ヘッダーが跳ねない（layout-shift の合計が小さい）。
// 直す前は 1280/1440/1920px で 0.12/0.17/0.14（2026-12-12 の測り直し D3）。原因は2つ:
//  (1) 1440px 以上は、読み終わってから左の面のある幅（ヘッダー・本文とも最大 1472px）に広がり、ヘッダーと見出しが横へ動く
//  (2) 「この日の水面傾向」のカードの取得中は 768px 以上で高さを取らず、着いた後に出走表の一覧を約280px 押し下げる
// 水面（race_conditions）の取得だけを 1.5秒遅らせ、(2) を確実に見る。CLS の「良」の上限 0.1 より小さい目安（根拠なし）
const MAX_SHIFT = 0.02;

for (const width of [1280, 1440, 1920]) {
  test(`会場ページが読み込みの途中に跳ねない ${width}px`, async ({ page }) => {
    await page.addInitScript(() => {
      window.__shift = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) if (!e.hadRecentInput) window.__shift += e.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.route("**/rest/v1/race_conditions*", async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      return route.fallback();
    });
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/venue/2", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("venue-day-water-card")).toBeVisible({ timeout: 45000 });
    await page.waitForTimeout(1500);
    const shift = await page.evaluate(() => window.__shift);
    console.log(`layout-shift の合計 ${width}px: ${shift.toFixed(4)}`);
    expect(shift).toBeLessThan(MAX_SHIFT);
  });
}
