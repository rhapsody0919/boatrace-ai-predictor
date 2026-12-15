// レース詳細の会場タブの頭と中身の出し分け（2026-12-15、visual-designer・ファン評価）。
// 頭に「<会場>の特徴」と会場ページへの入口を1つ置き、コース別成績と特徴の「艇番で見ると（過去90日）」は出さない
// （上の枠番別傾向と同じ90日・枠番×決まり手が2回出るため）。会場ページでは今までどおり出す
import { test, expect } from "./fixtures.js";

test.describe.configure({ timeout: 120000 });

test("会場タブの頭に見出しと会場ページへの入口があり、艇番で見るの畳みは出さない", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("boatai-language", "ja"));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/race/2026-09-29-16-12?tab=venue", { waitUntil: "domcontentloaded" });
  const tab = page.getByTestId("race-venue-tab");
  await expect(tab.locator(".race-venue-tab__title")).toHaveText("児島の特徴", { timeout: 60000 });
  await expect(tab.locator(".race-venue-tab__page")).toHaveAttribute("href", "/venue/16");
  // スマホで押せる高さ 44px 以上（ファン評価 2026-12-15 の P2）
  expect((await tab.locator(".race-venue-tab__page").boundingBox()).height).toBeGreaterThanOrEqual(44);
  await expect(tab.getByTestId("venue-course-section")).toBeVisible({ timeout: 30000 });
  await expect(tab.getByTestId("venue-details")).toHaveCount(0);
});

test("会場ページのコース別成績と特徴には艇番で見るの畳みが今までどおり出る", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("boatai-language", "ja"));
  await page.goto("/venue/16", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("venue-course-section").getByTestId("venue-details")).toHaveCount(1, { timeout: 60000 });
});
