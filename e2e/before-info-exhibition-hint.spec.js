// 直前情報の展示情報の表: 展示タイムの「?」に展示の前の括弧の値（過去90日の平均）と (n=) の意味を書き、
// 表の下の注に「今節〜」の行の (n=) には⚠を付けない理由を書く（M2 直前、ファン評価・visual-designer の P2、12/12）
import { test, expect } from "./fixtures.js";

const RACE = "/race/2026-09-29-16-12";

test("展示タイムの「?」に括弧の値の期間と走数、注に今節の行の⚠の扱いが出る", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(RACE);
  await page.locator('.race-tabs-btn[data-tab-id="beforeInfo"]').click();
  const row = page
    .locator(".drt-table tbody tr")
    .filter({ has: page.locator(".drt-label-cell", { hasText: /^展示タイム/ }) })
    .first();
  await expect(row).toBeVisible({ timeout: 30000 });
  await row.locator(".term-hint__button").first().click();
  const pop = page.locator(".term-hint__popover");
  await expect(pop).toContainText("過去90日からこのレースの前の走まで（同じ日の前の走も含む）の展示タイムの平均");
  await expect(page.getByText("「今節〜」の行と展示タイムの括弧の (n=) は平均に使った走の数で、⚠は付けません")).toBeVisible();
});
