// 直前情報の展示の表で、値の下の「+0.08」が何との差かを、差の出る行の「?」が言う（差の無い直線の「?」は言わない）。
// 差の表示はオーナー 2026-12-16「全部推奨どおり」の案A（#4970）。「何との差か画面に書いていない」はそのファン評価の P2
import { test, expect } from "./fixtures.js";

// オリジナル展示（一周・まわり足・直線）がそろう録画のレース（race-before-info-tiers.spec.js と同じ）
const RACE = "/race/2026-09-29-16-12";
const GAP_TEXT = "最も速い値より何秒遅いか";

const labelCell = (table, label) =>
  table
    .locator("tbody tr")
    .locator(".drt-label-cell")
    .filter({ hasText: new RegExp(`^${label}`) })
    .first();

for (const width of [375, 1440]) {
  test(`差の出る行の「?」が差の意味を言う ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(RACE);
    await page.locator('.race-tabs-btn[data-tab-id="beforeInfo"]').click();
    const table = page.locator(".drt-table").first();
    await expect(table.locator("tbody tr")).toHaveCount(20, { timeout: 30000 });

    const popover = page.locator(".term-hint__popover");
    for (const label of ["展示タイム", "一周", "まわり足"]) {
      // 説明の先にある差が、この表に本当に出ている（説明だけが残る形を拾う）
      const row = table
        .locator("tbody tr")
        .filter({ has: page.locator(".drt-label-cell").filter({ hasText: new RegExp(`^${label}`) }) })
        .first();
      await expect(row.locator(".rbi-gap").first(), label).toBeVisible();
      await labelCell(table, label).locator(".term-hint__button").click();
      await expect(popover, label).toContainText(GAP_TEXT);
      await labelCell(table, label).locator(".term-hint__button").click();
      await expect(popover).toHaveCount(0);
    }
    await labelCell(table, "直線").locator(".term-hint__button").click();
    await expect(popover).toBeVisible();
    await expect(popover).not.toContainText(GAP_TEXT);
  });
}
