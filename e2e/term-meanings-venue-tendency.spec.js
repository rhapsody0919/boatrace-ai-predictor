// 会場タブ「この会場の枠番別傾向」の「?」（2026-12-15 に基本情報から会場タブへ移した）（見出し・決まり手・トップスタート率・負けた際の相手決まり手・展示最速→1着）は、頭に用語の意味の段を出す
// （indicator-parts/plan.md §14。決まり手は boatrace.jp 用語辞典 07/y_043）
import { test, expect } from "./fixtures.js";

const RACE = "/race/2026-10-09-20-09";
const ROWS = [
  ["決まり手", "決まり手とは", "逃げ・差し・まくり・まくり差し・抜き・恵まれの6種類"],
  ["トップスタート率", "トップスタートとは", "そのレースの艇の中で一番早いこと"],
  ["負けた際の相手決まり手", "決まり手とは", "1着になった艇の勝ち方"],
  ["展示最速", "展示タイムとは", "直線150mのタイム"],
];

async function expectMeaning(page, button, heading, text) {
  await button.click();
  const first = page.locator(".term-hint__popover > .term-hint__stage").first();
  await expect(first.locator(".term-hint__heading"), heading).toHaveText(heading);
  await expect(first, heading).toContainText(text);
  await button.click();
  await expect(page.locator(".term-hint__popover")).toHaveCount(0);
}

for (const width of [375, 1440]) {
  test(`会場の枠番別傾向の「?」は頭に用語の意味を出す ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(RACE);
    await page.locator('.race-tabs-btn[data-tab-id="venue"]').click();
    const panel = page.locator(".venue-tendency-panel");
    await expect(panel).toBeVisible({ timeout: 30000 });
    await expectMeaning(page, panel.locator(".vtp-header .term-hint__button"), "枠番とは", "実際に入るコースとは違うことがある");
    if ((await panel.locator(".vtp-header-toggle").getAttribute("aria-expanded")) !== "true") {
      await panel.locator(".vtp-header-toggle").click();
    }
    for (const [label, heading, text] of ROWS) {
      const cell = panel.locator("td.vtp-label-cell").filter({ hasText: label }).first();
      await expectMeaning(page, cell.locator(".term-hint__button"), heading, text);
    }
  });
}
