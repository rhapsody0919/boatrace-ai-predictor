// 「?」の説明のうち、読み方だけの文は「読み方」、まだ確かめていない事だけの文は「確かめた事」の小見出しの段で出す
// （indicator-parts/plan.md §14「「?」の中の分け方」、文は変えない。2連率・部品交換・展示ST で見る）
import { test, expect } from "./fixtures.js";

const RACE = "/race/2026-09-29-16-12";

async function headings(page, table, label) {
  // 名前の札（.drt-label-full）で行を選ぶ。出走表の行の見出しは td でなく link を含むので、行で絞る
  const button = table
    .locator("tbody tr")
    .filter({ has: page.locator(".drt-label-full", { hasText: new RegExp(`^${label}$`) }) })
    .first()
    .locator(".term-hint__button")
    .first();
  await button.click();
  const stages = page.locator(".term-hint__popover > .term-hint__stage");
  const out = await stages.evaluateAll((els) =>
    els.map((el) => [el.querySelector(".term-hint__heading")?.textContent ?? "", el.textContent]),
  );
  await button.click();
  await expect(page.locator(".term-hint__popover")).toHaveCount(0);
  return out;
}

test("2連率の「?」は意味の段の下に「読み方」の段を出す", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(`${RACE}?tab=basic`);
  const table = page.locator(".drt-table").first();
  await expect(table.locator("tbody tr").first()).toBeVisible({ timeout: 30000 });
  const got = await headings(page, table, "全国2連率");
  expect(got.map(([h]) => h)).toEqual(["全国2連率とは", "読み方"]);
  expect(got[1][1]).toContain("数値が高いほど、2着以内に入ることが多い選手です");
});

test("部品交換は「読み方」、展示ST は「確かめた事」の段で出す", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(RACE);
  await page.locator('.race-tabs-btn[data-tab-id="beforeInfo"]').click();
  const table = page.locator(".drt-table").first();
  await expect(table.locator("tbody tr").first()).toBeVisible({ timeout: 30000 });
  const parts = await headings(page, table, "部品交換");
  expect(parts.map(([h]) => h)).toEqual(["部品交換とは", "読み方"]);
  expect(parts[1][1]).toContain("交換自体の良し悪しを示すものではありません");
  const exSt = await headings(page, table, "展示ST");
  expect(exSt.map(([h]) => h)).toEqual(["展示STとは", "確かめた事"]);
  expect(exSt[1][1]).toContain("金の枠を付ける基準には届きませんでした");
});
