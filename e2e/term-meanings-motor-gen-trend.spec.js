// モーターの世代の推移の率の「?」は、2連率の図では「モーター2連率とは」、3連率の図では「モーター3連率とは」を頭に出す
// （鍵を motorGenTrendRate2・motorGenTrendRate3 に分けた。共有のままだと3連率の図に2連率の意味が出る）
import { test, expect } from "./fixtures.js";
import { mockGeneration, raceId } from "./motorGenerationMock.js";

async function openTrend(page) {
  await page.goto(`/race/${raceId}?tab=motor`);
  const head = page.locator(".motor-condition-container .trc-head");
  await expect(head.locator(".trc-title")).toHaveText("6基の今の値", { timeout: 30000 });
  await head.locator(".trc-tab", { hasText: "推移" }).click();
  return head;
}

async function expectMeaning(page, button, heading, text) {
  await button.click();
  const first = page.locator(".term-hint__popover > .term-hint__stage").first();
  await expect(first.locator(".term-hint__heading"), heading).toHaveText(heading);
  await expect(first, heading).toContainText(text);
  await button.click();
  await expect(page.locator(".term-hint__popover")).toHaveCount(0);
}

test("推移の率の「?」は、2連率と3連率でそれぞれの意味を頭に出す", async ({ page }) => {
  await mockGeneration(page);
  const head = await openTrend(page);
  await expect(head.locator(".trc-title")).toHaveText("2連率の推移");
  await expectMeaning(page, head.locator(".term-hint__button").first(), "モーター2連率とは", "2着以内に入った割合");

  await page.locator(".mtc-chip", { hasText: "3連率" }).click();
  await expect(head.locator(".trc-title")).toHaveText("3連率の推移");
  await expectMeaning(page, head.locator(".term-hint__button").first(), "モーター3連率とは", "3着以内に入った割合");
});
