// 直前情報の展示の表で、効き目を確かめていない行（展示ST・直線）には金枠を付けず値だけ、確かめた行（展示タイム・一周・まわり足）は今までどおり最良に金枠
// （plan.md §14「色は基準との差が偶然の幅を超えた所だけ」、意味づけ 2026-11-30。札を外した後、金枠の違いが「?」の中にしか残らなかった）
import { test, expect } from "./fixtures.js";

// オリジナル展示（一周・まわり足・直線）がそろう録画のレース（race-before-info-position-dots.spec.js と同じ）
const RACE = "/race/2026-09-29-16-12";

const rowOf = (table, label) =>
  table
    .locator("tbody tr")
    .filter({
      has: table.page().locator(".drt-label-cell", {
        hasText: new RegExp(`^${label}`),
      }),
    })
    .first();

test("展示ST・直線は金枠なし、展示タイム・一周・まわり足は金枠あり", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(RACE);
  await page.locator('.race-tabs-btn[data-tab-id="beforeInfo"]').click();
  const table = page.locator(".drt-table").first();
  await expect(table.locator("tbody tr")).toHaveCount(20, { timeout: 30000 });

  for (const label of ["展示ST", "直線"]) {
    const row = rowOf(table, label);
    await expect(
      row.locator("td.drt-cell .drt-value").first(),
      label,
    ).toBeVisible();
    await expect(row.locator("td.drt-best"), label).toHaveCount(0);
    await row.locator(".term-hint__button").click();
    await expect(page.locator(".term-hint__popover"), label).toContainText(
      "金の枠を付ける基準には届きませんでした",
    );
    await row.locator(".term-hint__button").click();
  }
  for (const label of ["展示タイム", "一周", "まわり足"]) {
    await expect(
      rowOf(table, label).locator("td.drt-best"),
      label,
    ).not.toHaveCount(0);
  }
  // 凡例にも、展示ST・直線に枠を付けないことを書く（「⚠のとき」以外の例外が凡例に無いと、欠けに見える）。
  // 凡例は表の下の段落から、展示情報の表の見出しの「?」へ移した（オーナー 2026-12-15「文字が多い」）。文は同じ
  await page.locator(".race-before-info-tab .rbi-heading .term-hint__button").first().click();
  await expect(page.locator(".term-hint__popover")).toContainText("展示ST・直線の行には付けません");
});
