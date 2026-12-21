import { test, expect } from "./fixtures.js";

/**
 * データ出走表の符号つきの差は共通の「+ / −（U+2212、ハイフンでない）/ ±」（M 規則1、src/pure/dataFormat.js の formatSigned、
 * オーナー 2026-12-07）。前は当地勝率の下の差と勝率の変化が ASCII のハイフン「-0.89」だった。録画にある若松9R。
 */
const RACE = "/race/2026-10-09-20-09";

test("当地勝率の下の全国との差は、マイナスを − で書く", async ({ page }) => {
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: /^基本情報$/ }).click();
  const diffs = page.locator(".data-race-table .drt-local-diff");
  await expect(diffs).toHaveText(["−0.89", "−0.98", "+1.52", "+0.04", "−0.36", "−2.86"], { timeout: 30000 });
});
