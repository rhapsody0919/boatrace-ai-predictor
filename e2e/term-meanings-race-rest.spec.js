// 出走表の残りの行（枠番勝率・想定コース1着率・単勝回収率・今節の前走・展示進入）と「公式」の札の「?」は、頭に用語の意味の段を出す
// （indicator-parts/plan.md §14、inventory/hints-2.md・hints-3.md。枠番勝率の中身は1着率）
import { test, expect } from "./fixtures.js";

const RACE = "/race/2026-10-09-20-09";
const ROWS = [
  { label: /^枠番勝率/, heading: "枠番勝率とは", text: "着順の点ではなく1着の割合" },
  { label: /^想定コース1着率$/, heading: "想定コース1着率とは", text: "枠なりならこの選手が入るコース" },
  { label: /^単勝回収率$/, heading: "単勝回収率とは", text: "過去180日に毎回100円ずつ買っていたら" },
  { label: /^今節の前走$/, heading: "今節の前走とは", text: "このレースの直前に走ったレースの着順" },
  { label: /^展示進入$/, heading: "展示進入とは", text: "1コースが一番内側" },
];

async function expectMeaning(page, button, heading, text) {
  await button.click();
  const first = page.locator(".term-hint__popover > .term-hint__stage").first();
  await expect(first.locator(".term-hint__heading")).toHaveText(heading);
  await expect(first).toContainText(text);
  await button.click();
  await expect(page.locator(".term-hint__popover")).toHaveCount(0);
}

for (const width of [375, 1440]) {
  test(`出走表の残りの行と「公式」の「?」は頭に用語の意味を出す ${width}px`, async ({ page }) => {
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
      await expectMeaning(page, tr.locator(".term-hint__button"), row.heading, row.text);
    }
    const official = page.locator(".rbit-chip", { hasText: "公式" }).locator("xpath=..").locator(".term-hint__button");
    await expectMeaning(page, official.first(), "「公式」とは", "公式の出走表に載る成績");
  });
}
