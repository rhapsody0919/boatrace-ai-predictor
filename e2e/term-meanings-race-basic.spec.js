// 出走表の基本情報の行の「?」は、頭に用語の意味の段（「〇〇とは」と1文）を出す。全国2連率の行にも「?」が出る
// （indicator-parts/plan.md §14、inventory/hints-1.md §5。公式の定義は boatrace.jp の用語辞典）
import { test, expect } from "./fixtures.js";

const RACE = "/race/2026-10-09-20-09";
const ROWS = [
  { label: /^級別・勝率$/, heading: "級別・勝率とは", text: "勝率は着順の点の1走あたりの平均" },
  { label: /^当地勝率$/, heading: "当地勝率とは", text: "この会場のレースだけで出した勝率" },
  { label: /^全国2連率$/, heading: "全国2連率とは", text: "全国のレースで2着以内に入った割合" },
  { label: /^ST安定度$/, heading: "ST安定度とは", text: "展示STと本番STのズレの平均" },
];

for (const width of [375, 1440]) {
  test(`出走表の行の「?」は頭に用語の意味を出す ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(RACE);
    await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
    const table = page.locator(".drt-table").first();
    await expect(table).toBeVisible({ timeout: 30000 });
    for (const row of ROWS) {
      const tr = table
        .locator("tbody tr")
        .filter({ has: page.locator(".drt-label-full", { hasText: row.label }) })
        .first();
      await tr.locator(".term-hint__button").click();
      const first = page.locator(".term-hint__popover > .term-hint__stage").first();
      await expect(first.locator(".term-hint__heading")).toHaveText(row.heading);
      await expect(first).toContainText(row.text);
      // 閉じてから次の行へ
      await tr.locator(".term-hint__button").click();
      await expect(page.locator(".term-hint__popover")).toHaveCount(0);
    }
  });
}
