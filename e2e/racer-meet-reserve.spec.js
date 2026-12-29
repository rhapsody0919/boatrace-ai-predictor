import { test, expect, e2eTodayJST } from "./fixtures.js";

/**
 * 選手ページの「今節」の段: 最新の出走が今日の選手は、今日の走の読みを待たずに段の高さを取る。今日でない選手は空きを作らない。
 * 今日の走の読み（race_id=like.）を止めたまま、段の有無を見る
 */

test.use({ viewport: { width: 375, height: 812 } });

const dayBefore = (d) => new Date(Date.parse(`${d}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);

for (const [name, date, count] of [
  ["最新の出走が今日なら、走の読みが届く前から段がある", () => e2eTodayJST(), 1],
  ["最新の出走が前の日なら、段を置かない", () => dayBefore(e2eTodayJST()), 0],
]) {
  test(name, async ({ page }) => {
    // 今日の走の読みは返さない
    await page.route(/\/rest\/v1\/race_entries\?.*race_id=like\./, () => {});
    // 最新の出走の1行（ページの基本の取得）
    await page.route(/\/rest\/v1\/race_entries\?select=grade(%2C|,)race_id/, (route) =>
      route.fulfill({ json: [{ grade: "A1", race_id: `${date()}-12-01`, win_rate: 7.5, local_win_rate: 7.1, global_2rate: 55, f_count: 0, motor_number: 14 }] }),
    );
    await page.goto("/racer/3941", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("racer-summary")).toBeVisible();
    await expect(page.locator('section[aria-label="今節"]')).toHaveCount(count);
  });
}
