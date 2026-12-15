// レース詳細の「会場」タブ（オーナー 2026-12-15「会場の特徴は会場タブにまとめる」、案は今節の後）。
// 今節の後に並び、押すと ?tab=venue になり、会場の特徴（枠番別傾向・コース別成績と特徴）を出して、下にデータ出走表を重ねない。
// ?tab=venue のリンクで開くと会場タブで開く
import { test, expect } from "./fixtures.js";

const RACE = "/race/2026-09-29-16-12";

test.use({ viewport: { width: 375, height: 812 } });
// 録画の再生で最初の描画に時間がかかる（手元の重い機械で 60 秒を超えた）
test.describe.configure({ timeout: 120000 });

test("会場タブは今節の後に並び、押すと会場の特徴を出して出走表を重ねない", async ({ page }) => {
  await page.goto(RACE, { waitUntil: "domcontentloaded" });
  const ids = page.locator(".race-tabs-btn");
  await expect(ids.first()).toBeVisible({ timeout: 60000 });
  const order = await ids.evaluateAll((els) => els.map((el) => el.dataset.tabId));
  expect(order.indexOf("venue"), "会場は今節のすぐ後").toBe(order.indexOf("meet") + 1);

  await page.locator('.race-tabs-btn[data-tab-id="venue"]').click();
  await expect(page).toHaveURL(/[?&]tab=venue/);
  const tab = page.getByTestId("race-venue-tab");
  await expect(tab.locator(".venue-tendency-panel")).toBeVisible({ timeout: 30000 });
  await expect(tab.getByTestId("venue-course-section")).toBeVisible();
  await expect(page.locator(".data-race-table")).toHaveCount(0);
});

test("?tab=venue のリンクで開くと会場タブで開く", async ({ page }) => {
  await page.goto(`${RACE}?tab=venue`, { waitUntil: "domcontentloaded" });
  await expect(page.locator('.race-tabs-btn[data-tab-id="venue"]')).toHaveAttribute("aria-selected", "true", { timeout: 60000 });
  await expect(page.getByTestId("race-venue-tab")).toBeVisible();
});
