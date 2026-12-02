// 枠別情報タブの ST考察の「?」（見出し・級別・安定率・抜出・出遅率）は、頭に用語の意味の段を出す
// （indicator-parts/plan.md §14、inventory/hints-2.md の H-104〜H-107。F・L は boatrace.jp 用語辞典 28/y_238・19/y_175）
import { test, expect } from "./fixtures.js";

// ST考察が出る録画のレース（flying-late-badge.spec.js と同じ）
const RACE = "/race/2026-09-25-01-07";
const ROWS = [
  ["級別", "級別・F・Lとは", "Lは0秒から1秒を過ぎてスタートラインを越えたもの"],
  ["安定率", "安定率とは", "0.05秒以内でスタートできた走の割合"],
  ["抜出", "抜出とは", "0.07秒以上早くスタートした回数"],
  ["出遅率", "出遅率とは", "公式の出遅れ（L）の本数とは別の数"],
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
  test(`ST考察の「?」は頭に用語の意味を出す ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(RACE);
    await page.locator(".race-tabs-btn", { hasText: "枠別情報" }).click();
    const card = page.locator(".rsc-card");
    await card.waitFor({ state: "visible", timeout: 30000 });
    await expectMeaning(page, card.locator(".rsc-title .term-hint__button"), "STとは", "スタートラインを通るまでの秒数");
    for (const [label, heading, text] of ROWS) {
      const th = card.locator("tbody th.rsc-label-th").filter({ hasText: new RegExp(`^${label}`) }).first();
      await expectMeaning(page, th.locator(".term-hint__button"), heading, text);
    }
  });
}
