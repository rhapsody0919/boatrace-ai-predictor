import { test, expect } from "./fixtures.js";

// G1 束1b（plan.md §14）: データ出走表の「調子」は 90日前との差を符号つきの数字（+0.16・-0.37）だけで出し、
// ↑↓→ の矢印と緑・赤を付けない。丸めて 0 になる差は「-0.00」でなく「±0.00」（当地の差と同じ）。
// 直す前は「↑0.16」「↓0.37」と緑・赤だった
const RACE = "/race/2026-10-09-20-09";

// 録画のこのレースは 90日前の勝率が空なので、応答を差し替える。90日前の勝率は 5.00
// （今の勝率 6.53/5.52/4.40/3.77/4.99/3.66 との差が＋にも−にもなる）。5号艇だけ 4.994 で差 -0.004
const PAST_ENTRIES =
  /\/rest\/v1\/race_entries\?select=race_id%2Cracer_id%2Cwin_rate/;
const PAST_WIN_RATE = { 4695: 4.994 };

test.describe("データ出走表の調子は符号つきの差（G1 束1b）", () => {
  for (const width of [375, 1440]) {
    test(`${width}px: 調子は矢印なしの符号つきの差`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.route(PAST_ENTRIES, (route) => {
        const m = decodeURIComponent(route.request().url()).match(
          /racer_id=in\.\(([^)]*)\)/,
        );
        const ids = m ? m[1].split(",") : [];
        route.fulfill({
          contentType: "application/json",
          body: JSON.stringify(
            ids.map((id) => ({
              race_id: "2026-07-05-20-01",
              racer_id: Number(id),
              win_rate: PAST_WIN_RATE[id] ?? 5,
            })),
          ),
        });
      });
      await page.goto(RACE);
      await page
        .locator(".race-tabs-btn", { hasText: "基本情報" })
        .first()
        .click();
      const table = page.locator(".drt-table").first();
      await expect(table).toBeVisible({ timeout: 30000 });
      const row = table
        .locator("tbody tr")
        .filter({ has: page.locator(".drt-label-full", { hasText: "勝率の変化" }) })
        .first();
      await expect(row).toBeVisible({ timeout: 30000 });
      await expect(row.locator("td.drt-cell")).toHaveText(
        ["+1.53", "+0.52", "−0.60", "−1.23", "±0.00", "−1.34"],
        { timeout: 30000 },
      );
    });
  }
});
