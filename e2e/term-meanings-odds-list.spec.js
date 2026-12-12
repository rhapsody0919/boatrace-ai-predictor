// オッズ一覧タブの凡例（オッズと人気）と拡連複の案内の末尾に、意味の段だけの「?」を足す
// （「?」の無かった7語、オーナー 2026-12-03。置き場は term-seven-placements の案）
import { test, expect } from "./fixtures.js";

// 全券種の全通りオッズが保存された過去レース（smoke/race-detail-odds-analysis.spec.js と同じ）
const RACE = "/race/2026-09-18-02-08";

async function expectMeaningOnly(page, button, heading, text) {
  await button.click();
  const stages = page.locator(".term-hint__popover > .term-hint__stage");
  // 説明（termHints）の無い「?」は意味の段だけで、区切り線も出さない
  await expect(stages, heading).toHaveCount(1);
  await expect(stages.first().locator(".term-hint__heading"), heading).toHaveText(heading);
  await expect(stages.first(), heading).toContainText(text);
  await button.click();
  await expect(page.locator(".term-hint__popover")).toHaveCount(0);
}

for (const width of [375, 1440]) {
  test(`オッズ一覧の凡例と拡連複の案内の「?」は意味の段を出す ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(RACE);
    await page.locator('.race-tabs-btn[data-tab-id="oddsList"]').click({ timeout: 20000 });
    await expect(page.locator(".rol-block")).toHaveCount(6, { timeout: 20000 });

    // 3連単の案内の末には「合成オッズとは」の「?」が1つ出る（オーナー 2026-12-12）
    const composite = page.locator(".rol-guide .term-hint__button");
    await expect(composite).toHaveCount(1);
    await composite.click();
    const compositeStages = page.locator(".term-hint__popover > .term-hint__stage");
    await expect(compositeStages.first().locator(".term-hint__heading")).toHaveText("合成オッズとは");
    await expect(page.locator(".term-hint__popover")).toContainText("下の2単（同じ1着-2着の2連単）と比べる");
    await composite.click();
    await expect(page.locator(".term-hint__popover")).toHaveCount(0);
    await expectMeaningOnly(page, page.locator(".rol-legend .term-hint__button"), "オッズと人気とは", "締切まで動く");

    await page.locator(".rol-chip", { hasText: "拡連複" }).click();
    await expectMeaningOnly(page, page.locator(".rol-guide .term-hint__button"), "拡連複とは", "どちらも3着以内");
  });
}
