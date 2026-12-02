// 分析ツールのモーター表の公式2連率、レース詳細の決まり手の行、選手ページの決まり手傾向の「?」は、頭に用語の意味の段を出す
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
  test(`モーター表の公式2連率の「?」は頭にモーター2連率の意味を出す ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    // 録画のある児島7R（motor-strength-compare.spec.js と同じ）
    await page.goto("/winning-technique?tab=motor&venue_code=16&race_id=2026-09-30-16-07");
    const head = page.locator(".motor-ranking-table th.motor-wrap-head").first();
    await expect(head).toBeVisible({ timeout: 30000 });
    await expectMeaning(page, head.locator(".term-hint__button"), "モーター2連率とは", "2着以内に入った割合");
  });

  test(`決まり手の行と選手の決まり手傾向の「?」は頭に決まり手の意味を出す ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/race/2026-10-09-20-09");
    await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
    const table = page.locator(".drt-table").first();
    await expect(table).toBeVisible({ timeout: 30000 });
    const row = table.locator("tbody tr").filter({ has: page.locator(".drt-label-full", { hasText: /^決まり手$/ }) }).first();
    await expectMeaning(page, row.locator(".term-hint__button"), "決まり手とは", "1着になった艇の勝ち方");

    await page.goto("/racer/3941");
    const profile = page.locator(".racer-technique-profile h3", { hasText: "決まり手傾向" }).first();
    await expect(profile).toBeVisible({ timeout: 30000 });
    await expectMeaning(page, profile.locator(".term-hint__button"), "決まり手とは", "逃げ・差し・まくり・まくり差し・抜き・恵まれの6種類");
  });
}
