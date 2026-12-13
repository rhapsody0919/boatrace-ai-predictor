// トップ: 新人の節がアラートの節より先に着いても、後から上に入るアラートの節に押し下げられず、layout-shift の合計が小さい
// （#4803 の公開の後、夜のトップの CLS が CI で 0.107。返事の順で決まり、新人が先だと 0.10、2026-12-13）
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";

// 2026-12-05 23:10 JST（録画の日。最終の締切の後で、締切前の枠が無くアラートの節が最初の画面に入る）
const NIGHT = new Date("2026-12-05T14:10:00Z");
// CLS の「良」の上限 0.1 より小さい目安（根拠なし。夜のトップの試験と同じ）
const MAX_SHIFT = 0.02;

test("新人の節が先に着き、アラートの節が後から着いても、トップの layout-shift の合計が小さい", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) > 767, viewportSkipReason("モバイルの CLS を見る。767px 以下だけ"));
  await page.clock.setFixedTime(NIGHT);
  await page.addInitScript(() => {
    window.__shift = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (!e.hadRecentInput) window.__shift += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  // 両方とも空の返事（本番の 12/05 は0行）。アラートだけ遅らせて、新人が先に着く順を作る
  await page.route(/\/rest\/v1\/(rookie_daily|outer_alert_daily|outer_alert_predictions)\?/, async (route) => {
    if (route.request().url().includes("outer_alert_predictions")) await new Promise((r) => setTimeout(r, 800));
    await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".home-caution-entry")).toBeVisible({ timeout: 25000 });
  await expect(page.locator("#outer-alert")).toContainText("今日走る新人", { timeout: 10000 });
  await page.waitForTimeout(1500);
  const shift = await page.evaluate(() => window.__shift);
  console.log(`layout-shift の合計: ${shift.toFixed(4)}`);
  expect(shift).toBeLessThan(MAX_SHIFT);
});
