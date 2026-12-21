// 枠別情報の「?」の頭に集計期間の1行を置く（M2、12/3 の決定「各部品の「?」の頭に「集計期間: …」」）。
// 逃げシミュレーションは今日のレースでも期間を出す（以前は過去のレースの注の「?」にしか無かった）。6艇のコース別は切り替えの横の範囲と同じ
import { test, expect } from "./fixtures.js";

const RACE = "/race/2026-09-29-16-12";

for (const width of [375, 1440]) {
  test(`逃げシミュレーションと6艇のコース別の「?」の頭に集計期間 ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(RACE);
    await page.locator(".race-tabs-btn", { hasText: "枠別情報" }).click();
    const popover = page.locator(".term-hint__popover");

    const nige = page.locator(".nsc-title .term-hint__button");
    await expect(nige).toBeVisible({ timeout: 30_000 });
    await nige.click();
    await expect(popover.locator(".term-hint__period")).toHaveText(
      /^集計期間: \d{4}\/\d{2}\/\d{2}〜\d{4}\/\d{2}\/\d{2}$/,
    );
    await nige.click();
    await expect(popover).toHaveCount(0);

    const table = page.locator(".six-boat-course");
    const range = (await table.locator(".six-boat-course-range").innerText()).trim();
    expect(range).toMatch(/^\d{4}\/\d{2}\/\d{2}〜\d{4}\/\d{2}\/\d{2}$/);
    await table.locator(".six-boat-course-diff-head .term-hint__button").click();
    await expect(popover.locator(".term-hint__period")).toHaveText(`集計期間: ${range}`);
  });
}
