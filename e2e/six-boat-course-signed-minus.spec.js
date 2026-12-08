import { test, expect } from "./fixtures.js";

/**
 * 枠別情報の6艇のコース別の表の「平均との差」は共通の「+ / −（U+2212、ハイフンでない）/ ±」（M 規則1、
 * src/pure/dataFormat.js の formatSigned、オーナー 2026-12-07）。前はマイナスが ASCII のハイフン、0 は「+0.0」だった。
 * 録画にある戸田11R の枠別情報タブ。
 */
test("6艇の表の差は − と + で書き、ハイフンや +0.0 を出さない", async ({ page }) => {
  await page.goto("/race/2026-09-27-02-11?tab=waku");
  const diffs = page.locator(".six-boat-course .six-boat-course-diff");
  await expect(diffs.first()).toBeVisible({ timeout: 30000 });
  const texts = await diffs.allTextContents();
  expect(texts.some((s) => s.startsWith("−")), texts.join(" ")).toBe(true);
  for (const s of texts) {
    expect(s, texts.join(" ")).toMatch(/^(—|[+−]\d+\.\dpt|±0\.0pt)$/);
  }
});
