// レース詳細の見出しのグレードの札の横に、意味の段だけの「?」を足す
// （「?」の無かった7語、オーナー 2026-12-03。置き場は term-seven-placements の案。グレードは boatrace.jp 用語辞典 08/y_057）
import { test, expect } from "./fixtures.js";

// G1 の札が出る録画のレース（smoke/race-detail-heading.spec.js）
const G1_RACE = "/race/2026-09-27-20-12";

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
  test(`グレードの札の横の「?」は意味の段を出す ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(G1_RACE);
    const kicker = page.locator(".race-detail-kicker");
    await expect(kicker.locator(".race-detail-grade")).toHaveText("G1", { timeout: 25000 });
    await expectMeaningOnly(page, kicker.locator(".term-hint__button"), "グレードとは", "G1（プレミアムG1を含む）");
  });
}
