// 選手ページの「?」（期別成績の見出し・機力指数）は、頭に用語の意味の段を出す
// （indicator-parts/plan.md §14。期は boatrace.jp 用語辞典 07/y_048、機力は辞典に無く「足」01/y_003 に寄せた）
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
  test(`期別成績の「?」は頭に用語の意味を出す ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/racer/3941");
    const heading = page.locator(".racer-official-block h3", { hasText: "期別成績" }).first();
    await expect(heading).toBeVisible({ timeout: 30000 });
    await expectMeaning(page, heading.locator(".term-hint__button"), "期別成績とは", "これで翌1〜6月・7〜12月の級別が決まる");
  });

  test(`機力指数の「?」は頭に用語の意味を出す ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/racer/4586");
    const index = page.locator(".racer-motor-status-index");
    await expect(index).toBeVisible({ timeout: 30000 });
    await expectMeaning(page, index.locator(".term-hint__button"), "機力とは", "モーター・プロペラ・ボートが生む艇の足");
  });
}
