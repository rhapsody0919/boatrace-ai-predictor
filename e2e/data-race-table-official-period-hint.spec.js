// データ出走表の公式の3行（級別・勝率・当地勝率・全国2連率）の札は「公式」のまま、窓と「走数は載らない」を「?」に書く
// （plan.md §14「期間は札に書かず「?」へ」、M2 タブの外、取りまとめ 12/12。窓は docs/knowledge/data-definitions.md）
import { test, expect } from "./fixtures.js";

const RACE = "/race/2026-09-29-16-12";

const rowOf = (page, label) =>
  page.locator(".drt-table tbody tr").filter({ has: page.locator(".drt-label-cell", { hasText: label }) }).first();

test("公式の3行の「?」に、全国は節の初日の月を含む6か月・当地は前々年の1月からの窓と、出走数が載らない旨が出る", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${RACE}?tab=basic`);
  await expect(page.locator(".drt-table tbody tr").first()).toBeVisible({ timeout: 30000 });
  const cases = [
    ["級別・勝率", "節の初日の月を含む6か月"],
    ["当地勝率", "前々年の1月1日から今節の前まで"],
    ["全国2連率", "節の初日の月を含む6か月"],
  ];
  for (const [label, period] of cases) {
    const row = rowOf(page, label);
    await expect(row.locator(".drt-label-note"), label).toHaveText("公式");
    const button = row.locator(".term-hint__button").first();
    await button.click();
    const pop = page.locator(".term-hint__popover");
    await expect(pop, label).toContainText(period);
    await expect(pop, label).toContainText("公式の出走表に出走数は載らないため");
    await button.click();
    await expect(pop).toHaveCount(0);
  }
});
