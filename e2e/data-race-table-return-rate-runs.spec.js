import { test, expect } from "./fixtures.js";

// G1 束1a（plan.md §14）: データ出走表の「単勝回収率」は値の下に走数（母数）を添え、100%以上の緑太字と1位の金枠を外す。
// 直す前は走数が無く、16〜26走でも率だけが出て 100%以上が緑だった（11/24 の点検）
const RACE = "/race/2026-10-09-20-09";

// 録画のこのレースは回収率が空なので、応答を差し替えて艇番ごとの走数つきの値を出す
const RETURN_RATE = /\/rest\/v1\/rpc\/get_race_return_rate/;
const RETURN_ROWS = [1, 2, 3, 4, 5, 6].map((boat) => ({
  boat_number: boat,
  win_return_rate: [118, 82, 38, 0, 100, 0][boat - 1],
  sample_count: [24, 17, 9, 12, 30, 5][boat - 1],
}));

test.describe("データ出走表の回収率に走数（G1 束1a）", () => {
  for (const width of [375, 1440]) {
    test(`${width}px: 回収率の値の下に走数が出る`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.route(RETURN_RATE, (route) =>
        route.fulfill({
          contentType: "application/json",
          body: JSON.stringify(RETURN_ROWS),
        }),
      );
      await page.goto(RACE);
      await page
        .locator(".race-tabs-btn", { hasText: "基本情報" })
        .first()
        .click();
      const table = page.locator(".drt-table").first();
      await expect(table).toBeVisible({ timeout: 30000 });
      const row = table
        .locator("tbody tr")
        .filter({ has: page.locator(".drt-label-full", { hasText: "回収率" }) })
        .first();
      await expect(row).toBeVisible({ timeout: 30000 });
      const cells = row.locator("td.drt-cell");
      await expect(cells).toHaveText(
        ["118%24走", "82%17走", "38%9走", "0%12走", "100%30走", "0%5走"],
        { timeout: 30000 },
      );
      // 金枠（最良）を付けない（オーナー 2026-11-30）
      await expect(row.locator("td.drt-best")).toHaveCount(0);
    });
  }
});
