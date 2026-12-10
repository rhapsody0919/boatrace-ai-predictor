// 「?」の吹き出しの一番上に意味の段（「平均STとは」と1文）を出し、その下に今までの説明を続ける。
// 区切り線は意味の後の1本だけ（indicator-parts/plan.md §14「「?」の中の分け方」、オーナー 2026-11-30）
import { test, expect } from "./fixtures.js";

const RACE = "/race/2026-10-09-20-09";

for (const width of [375, 1440]) {
  test(`平均ST の「?」は頭に意味の段を出し、その下に今までの説明が続く ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(RACE);
    await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
    const table = page.locator(".drt-table").first();
    const official = table
      .locator("tbody tr")
      // 勝率・当地・2連率にも出所の札「公式」が付いた（#3925）ので、名で平均ST の行に絞る
      .filter({ has: page.locator(".drt-label-full", { hasText: /^平均ST$/ }) })
      .filter({ has: page.locator(".drt-label-note", { hasText: "公式" }) })
      .first();
    await expect(official).toBeVisible({ timeout: 30000 });
    await official.locator(".term-hint__button").click();
    const popover = page.locator(".term-hint__popover");
    const stages = popover.locator(":scope > .term-hint__stage");
    await expect(stages.first().locator(".term-hint__heading")).toHaveText("平均STとは");
    await expect(stages.first()).toContainText("大時計が0秒を指してから、スタートラインを通るまでの秒数の平均");
    await expect(stages.nth(1)).toContainText("2025/11/1〜2026/4/30 の成績");
    // 線は意味の段の下の1本だけ
    const borders = await stages.evaluateAll((els) =>
      els.map((el) => getComputedStyle(el).borderBottomStyle),
    );
    expect(borders).toEqual(["solid", "none"]);
    // 小見出しは xs（スマホ 12px、PC は 12/9 から 14px）で、本文より小さい
    const size = await stages.first().locator(".term-hint__heading").evaluate((el) => getComputedStyle(el).fontSize);
    expect(size).toBe(width >= 1200 ? "14px" : "12px");
  });
}

test("意味の辞書に無い「?」は今までどおり説明だけ（段の小見出しを出さない）", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.route("**/api/predictions/**", (route) =>
    route.fulfill({ json: { generatedAt: null, updatedAt: null, races: [] } }),
  );
  await page.goto("/venue/22");
  const table = page.getByTestId("venue-course-table");
  await expect(table).toBeVisible({ timeout: 20000 });
  await table.locator("thead .term-hint__button").first().click();
  const popover = page.locator(".term-hint__popover");
  await expect(popover).toContainText("灰の棒はこの会場の1着率");
  await expect(popover.locator(".term-hint__heading")).toHaveCount(0);
});
