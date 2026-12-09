// トップ: 夜（最終の締切の後）に、締切前の枠の読み込み中の高さ（375px で 302px）が着いた後に消えて、下のカードが
// 上へ詰まらない（GSC のモバイルの CLS 不良、2026-12-09 の 23時台に本番の 375px で 0.15）。
// 時計を録画の日の 23:10（JST）にし、録画の日のデータ（締切前のレースが残らない）で開く
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";

// 2026-12-05 23:10 JST（録画の日。最終の締切 22:45 の後）
const NIGHT = new Date("2026-12-05T14:10:00Z");
// CLS の「良」の上限 0.1 より小さい目安（根拠なし）
const MAX_SHIFT = 0.02;

test("最終の締切の後のトップは、締切前の枠が消えて下が詰まらず、layout-shift の合計が小さい", async ({ page }) => {
  // GSC の不良はモバイル。1024px 以上のトップには別のずれ（CI で 0.04〜0.10、未調査）があり、この試験の外
  test.skip((page.viewportSize()?.width ?? 0) > 767, viewportSkipReason("モバイルの CLS を見る。767px 以下だけ"));
  await page.clock.setFixedTime(NIGHT);
  await page.addInitScript(() => {
    window.__shift = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (!e.hadRecentInput) window.__shift += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".home-caution-entry")).toBeVisible({ timeout: 25000 });
  await page.waitForTimeout(3000);
  // 締切前のレースが残らない夜（枠の節が無い）を見ていることを確かめる
  await expect(page.locator(".upcoming-deadline")).toHaveCount(0);
  const shift = await page.evaluate(() => window.__shift);
  console.log(`layout-shift の合計: ${shift.toFixed(4)}`);
  expect(shift).toBeLessThan(MAX_SHIFT);
});
