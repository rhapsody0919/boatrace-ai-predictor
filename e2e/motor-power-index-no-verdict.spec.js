// 機力指数は値と期間・走数だけを出し、「実力以上に走っている」「選手の実力より低調」の判定語と、
// 符号だけで付く緑・赤を出さない（plan.md §14。部品 R-130・R-133・R-125）
import { test, expect } from "./fixtures.js";

// race-detail-motor-pc-layout と同じレース（録画あり。過去のレースなので一覧の機力指数は「-」、行を押すとドリルに出る）
const PATH = "/race/2026-09-29-16-12?tab=motor";

test("モーターのドリルの機力指数に判定語と良し悪しの色が無い", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(PATH, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".motor-ranking-table")).toBeVisible({ timeout: 30000 });
  await page.locator(".motor-ranking-table tbody tr").first().click();
  const summary = page.locator(".power-index-summary");
  await expect(summary).toBeVisible({ timeout: 30000 });
  await expect(summary).toContainText(/機力指数 [+-]?\d+\.\d（.+・\d+走の平均）/);
  await expect(summary).not.toContainText("実力以上");
  await expect(summary).not.toContainText("低調");
  await expect(summary).not.toHaveClass(/power-index-(good|bad)/);
  // 色は本文と同じ（緑・赤の字にしない）
  const colors = await summary.evaluate((el) => ({
    own: getComputedStyle(el).color,
    text: getComputedStyle(document.body).color,
  }));
  expect(colors.own).toBe(colors.text);
});
