// 直前情報のモーター・ボートの行が、375・768・1440px で6艇の列ごと横にはみ出さずに出る
import { test, expect } from "../fixtures.js";

test.describe.configure({ timeout: 180_000 });

const PATH = "/race/2026-09-21-05-12?tab=beforeInfo";

for (const width of [375, 768, 1440]) {
  test(`${width}px: モーター・ボートの行がある表が横にはみ出さない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(PATH, { waitUntil: "domcontentloaded" });
    const boat = page
      .locator(".race-before-info-tab .drt-table tbody tr")
      .filter({ has: page.locator(".drt-label-cell", { hasText: "ボート" }) });
    await expect(boat.locator("td.drt-cell")).toHaveCount(6, { timeout: 60_000 });
    await expect(boat.locator("td.drt-cell").first()).toContainText("No.");
    // モーターの行は取得が後から届く。骨組みのまま幅を測らない
    const motor = page
      .locator(".race-before-info-tab .drt-table tbody tr")
      .filter({ has: page.locator(".drt-label-cell", { hasText: "モーター" }) });
    await expect(motor.locator("td.drt-cell").first()).toContainText("No.", { timeout: 60_000 });
    const overflow = await page
      .locator(".race-before-info-tab .drt-table-wrapper")
      .evaluate((e) => e.scrollWidth - e.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
