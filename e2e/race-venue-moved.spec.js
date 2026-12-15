// 基本情報タブから枠番別傾向を外し（オーナー 2026-12-15、会場タブへ移した）、出走表の下に移った先の1行を置く。
// 1行の「会場タブを開く →」を押すと会場タブへ移り、そこに枠番別傾向がある
import { test, expect } from "./fixtures.js";

// 録画の再生で最初の描画に時間がかかる（手元の重い機械で 60 秒を超えた）
test.describe.configure({ timeout: 120000 });

test("基本情報に枠番別傾向は無く、移った先の1行から会場タブへ移れる", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("boatai-language", "ja"));
  await page.goto("/race/2026-09-29-16-12?tab=basic", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".data-race-table")).toBeVisible({ timeout: 60000 });
  await expect(page.locator(".venue-tendency-panel")).toHaveCount(0);
  const moved = page.getByTestId("race-venue-moved");
  await expect(moved).toContainText("会場");
  const btn = moved.locator("button");
  // 押せる範囲はスマホで高さ 44px 以上（ファン評価 P2）
  expect((await btn.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await btn.click();
  await expect(page.locator('.race-tabs-btn[data-tab-id="venue"]')).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("race-venue-tab").locator(".venue-tendency-panel")).toBeVisible({ timeout: 30000 });
});
