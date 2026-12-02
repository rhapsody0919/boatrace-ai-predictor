// レース詳細の決まり手型の行と、選手ページの決まり手傾向の「?」は、頭に決まり手の意味の段を出す
// （indicator-parts/plan.md §14。決まり手は boatrace.jp 用語辞典 07/y_043）
import { test, expect } from "./fixtures.js";

async function expectMeaning(page, button, heading, text) {
  await button.click();
  const first = page.locator(".term-hint__popover > .term-hint__stage").first();
  await expect(first.locator(".term-hint__heading"), heading).toHaveText(heading);
  await expect(first, heading).toContainText(text);
  await button.click();
  await expect(page.locator(".term-hint__popover")).toHaveCount(0);
}

for (const width of [375, 1440]) {
  test(`決まり手の行と選手の決まり手傾向の「?」は頭に決まり手の意味を出す ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/race/2026-10-09-20-09");
    await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
    const table = page.locator(".drt-table").first();
    await expect(table).toBeVisible({ timeout: 30000 });
    const row = table.locator("tbody tr").filter({ has: page.locator(".drt-label-full", { hasText: /^決まり手型$/ }) }).first();
    await expectMeaning(page, row.locator(".term-hint__button"), "決まり手とは", "1着になった艇の勝ち方");

    await page.goto("/racer/3941");
    const profile = page.locator(".racer-technique-profile h3", { hasText: "決まり手傾向" }).first();
    await expect(profile).toBeVisible({ timeout: 30000 });
    await expectMeaning(page, profile.locator(".term-hint__button"), "決まり手とは", "逃げ・差し・まくり・まくり差し・抜き・恵まれの6種類");
  });
}
