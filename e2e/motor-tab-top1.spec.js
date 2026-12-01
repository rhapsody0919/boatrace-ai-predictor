// モータ情報タブの推移に1着率（当サイト集計）を選べる（オーナー 2026-12-01「モーター情報タブの中も1着率を選択できるようにしたい」）。
// 値そのものは verify-motor-tab-first-rate（純関数）が見る。ここは札・見出し・出どころの「?」
import { test, expect } from "./fixtures.js";
import { mockGeneration, raceId } from "./motorGenerationMock.js";

test("推移で1着率を選ぶと、見出し「1着率の推移」と札「当サイト集計」、「?」に出どころと分母が出る", async ({ page }) => {
  await mockGeneration(page);
  await page.goto(`/race/${raceId}?tab=motor`);
  const head = page.locator(".motor-condition-container .trc-head");
  await expect(head.locator(".trc-title")).toHaveText("6基の今の値", { timeout: 30000 });
  await head.locator(".trc-tab", { hasText: "推移" }).click();
  // 開いた最初は今までどおり2連率
  await expect(page.locator(".mtc-chip[aria-pressed='true']")).toHaveText("2連率");
  await expect(page.locator(".mtc-chip")).toHaveText(["1着率", "2連率", "3連率", "展示タイム"]);

  await page.locator(".mtc-chip", { hasText: "1着率" }).click();
  await expect(head.locator(".trc-title")).toHaveText("1着率の推移");
  await expect(head.locator(".mtc-tag")).toHaveText("当サイト集計");
  await head.locator(".term-hint__button").click();
  const pop = page.locator(".term-hint__popover");
  await expect(pop).toContainText("公式の出走表に無い");
  await expect(pop).toContainText("欠場は除く");
});
