// 直前情報タブ「この枠からの進入コース」と枠別情報タブ「1コースが逃げたとき」の「?」は、頭に用語の意味の段を出す
// （indicator-parts/plan.md §14。boatrace.jp 用語辞典 12/y_105 進入コース・22/y_196 逃げ）
import { test, expect } from "./fixtures.js";

// 進入コースと逃げのカードが出る録画のレース（waku-course-no-boat-color.spec.js と同じ）
const RACE = "/race/2026-09-29-16-12";

async function expectMeaning(page, button, heading, text) {
  await button.click();
  const first = page.locator(".term-hint__popover > .term-hint__stage").first();
  await expect(first.locator(".term-hint__heading"), heading).toHaveText(heading);
  await expect(first, heading).toContainText(text);
  await button.click();
  await expect(page.locator(".term-hint__popover")).toHaveCount(0);
}

for (const width of [375, 1440]) {
  test(`進入コース・逃げの「?」は頭に用語の意味を出す ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(RACE);
    await page.locator('.race-tabs-btn[data-tab-id="beforeInfo"]').click();
    const entry = page.getByTestId("entry-course-dist");
    await expect(entry).toBeVisible({ timeout: 30000 });
    await expectMeaning(page, entry.locator(".rbi-heading .term-hint__button"), "進入コースとは", "前づけなどで枠番と違うことがある");

    await page.locator(".race-tabs-btn", { hasText: "枠別情報" }).click();
    const nige = page.locator(".nsc-card");
    await expect(nige).toBeVisible({ timeout: 30000 });
    await expectMeaning(page, nige.locator(".nsc-title .term-hint__button"), "逃げとは", "1マークを最初に回り、そのまま1着になる決まり手");
  });
}
