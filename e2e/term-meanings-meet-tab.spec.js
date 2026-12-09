// 今節タブの「?」の無かった3語（得点率・勝負駆け・節と勝ち上がり）に、意味の段だけの「?」を足す
// （オーナー 2026-12-03、置き場は term-seven-placements の案。得点率は boatrace.jp 用語辞典 38/y_287、準優勝戦 12/y_112）
import { test, expect } from "./fixtures.js";

// 今節の表が出る録画のレース（meet-tab-entrants.spec.js と同じ）
const RACE = "/race/2026-09-23-09-06";

async function expectMeaningOnly(page, button, heading, text) {
  await button.click();
  const stages = page.locator(".term-hint__popover > .term-hint__stage");
  // 説明（termHints）の無い「?」は意味の段だけで、区切り線も出さない
  await expect(stages, heading).toHaveCount(1);
  await expect(stages.first().locator(".term-hint__heading"), heading).toHaveText(heading);
  await expect(stages.first(), heading).toContainText(text);
  await expect(page.locator(".term-hint__stage--ruled")).toHaveCount(0);
  await button.click();
  await expect(page.locator(".term-hint__popover")).toHaveCount(0);
}

for (const width of [375, 1440]) {
  test(`今節タブの得点率・勝負駆け・節の「?」は意味の段を出す ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(RACE);
    await page.locator(".race-tabs-btn", { hasText: "今節" }).click();
    await expect(page.locator(".rmt-compare tbody tr").first()).toBeVisible({ timeout: 30000 });

    await expectMeaningOnly(page, page.locator(".rmt-note .term-hint__button"), "勝負駆けとは", "ファンの呼び方");
    // 見出し「6艇の今節」の「?」は、意味の段の後に金枠の凡例（読み方の段）を持つ。表の下の段落から移した
    // （H5 オーナー承認 12/9、plan.md §14）。推移の見出しにも「?」があるので、比較表のカードの見出しに絞る
    const title = page
      .locator(".rmt-card")
      .filter({ has: page.locator(".rmt-compare") })
      .locator(".rmt-card-title .term-hint__button");
    await title.click();
    const titleStages = page.locator(".term-hint__popover > .term-hint__stage");
    await expect(titleStages.first().locator(".term-hint__heading")).toHaveText("節と勝ち上がりとは");
    await expect(titleStages.first()).toContainText("各準優勝戦の上位が優勝戦へ進む");
    await expect(page.locator(".term-hint__popover")).toContainText("金の枠は6艇の中で最も良い値");
    await title.click();
    await expect(page.locator(".term-hint__popover")).toHaveCount(0);
    await expectMeaningOnly(
      page,
      page.locator(".rmt-compare thead th", { hasText: "得点率" }).locator(".term-hint__button"),
      "得点率とは",
      "10・8・6・4・2・1点",
    );
  });
}
