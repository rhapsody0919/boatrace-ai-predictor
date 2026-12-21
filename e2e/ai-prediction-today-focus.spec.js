import { test, expect } from "./fixtures.js";

/**
 * /ai-prediction の「今日の注目」（承認モック 12/18）。
 *   - AI予想タブで本命（1着の見込みが最も高い艇）の見込みが高い順に、今日のレース上位5件。締切が早いかでは選ばない
 *   - 結果が出た行には本命の着を付け（✓ は1着だけ）、出ていない行には付けない。行はレースの AI予想タブへ
 *   - 取得に失敗しても、ほかの節は消さない
 * 時計は JST 12:00（2026-12-10）に固定する。DB は差し替える。
 */

test.describe.configure({ timeout: 120_000 });

const TODAY = "2026-12-10";
const rid = (venue, no) => `${TODAY}-${String(venue).padStart(2, "0")}-${String(no).padStart(2, "0")}`;
const pwin = (fav, top) => [1, 2, 3, 4, 5, 6].map((b) => (b === fav ? top : (1 - top) / 5));
// [場, R, 締切, 本命, 本命の見込み, 着順（結果が出ていれば）]
const RACES = [
  [2, 1, "10:40", 1, 0.5, [1, 2, 3, 4, 5, 6]], // 結果あり・本命が1着
  [3, 2, "11:20", 2, 0.62, [4, 5, 6, 2, 3, 1]], // 結果あり・本命(2)が4着
  [4, 3, "12:30", 1, 0.55, null],
  [6, 5, "11:50", 3, 0.47, null], // 締切後で結果がまだ無い → 未確定
  [5, 4, "13:40", 1, 0.58, null],
  [7, 6, "14:00", 1, 0.3, null], // 上位5に入らない
  [8, 7, "14:30", 4, 0.45, null],
];

async function serve(page, { fail = false } = {}) {
  await page.clock.setFixedTime(new Date("2026-12-10T03:00:00Z"));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/outer_alert_predictions*", (route) => {
    if (fail) return route.fulfill({ status: 500, json: { message: "boom" } });
    return route.fulfill({ json: RACES.map(([v, n, , fav, top]) => ({ race_id: rid(v, n), p_win: pwin(fav, top), racer_ids: [1, 2, 3, 4, 5, 6], alert5_band: null, alert6_band: null })) });
  });
  await page.route("**/rest/v1/races?*", (route) =>
    route.fulfill({ json: RACES.map(([v, n, t]) => ({ race_id: rid(v, n), venue_code: v, race_number: n, start_time: `${t}:00`, cancellation_status: null })) }),
  );
  await page.route("**/rest/v1/race_results?*", (route) =>
    route.fulfill({ json: RACES.filter((r) => r[5]).map(([v, n, , , , order]) => ({ race_id: rid(v, n), refund_boats: null, ...Object.fromEntries(order.map((b, i) => [`rank${i + 1}`, b])) })) }),
  );
  await page.route("**/rest/v1/race_entries?*", (route) =>
    route.fulfill({ json: RACES.flatMap(([v, n]) => [1, 2, 3, 4, 5, 6].map((b) => ({ race_id: rid(v, n), boat_number: b, player_name: `選手${v}-${b}`, grade: "A1" }))) }),
  );
}

test("今日の注目: 本命の見込みが高い順に上位5件、結果が出た行だけに着、AI予想タブへの行", async ({ page }) => {
  await serve(page);
  await page.goto("/ai-prediction");
  const rows = page.getByTestId("ai-pred-focus-row");
  await expect(rows).toHaveCount(5, { timeout: 30000 });
  await expect(rows.nth(0)).toContainText("11:20"); // 62%
  await expect(rows.nth(0)).toContainText("1着の見込み 62%");
  await expect(rows.nth(0)).toContainText("4着");
  await expect(rows.nth(0)).not.toContainText("✓");
  await expect(rows.nth(1)).toContainText("13:40"); // 58%
  await expect(rows.nth(1).locator(".ai-pred__favrank")).toHaveCount(0); // 結果が出ていない行には着を付けない
  await expect(rows.nth(2)).toContainText("12:30"); // 55%
  await expect(rows.nth(3)).toContainText("10:40"); // 50%
  await expect(rows.nth(3)).toContainText("✓ 1着");
  await expect(rows.nth(3)).toContainText("選手2-1");
  await expect(rows.nth(4)).toContainText("11:50"); // 47%
  await expect(rows.nth(4)).toContainText("未確定");
  await expect(rows.nth(1)).not.toContainText("未確定"); // 締切前の行には付けない
  await expect(page.getByTestId("ai-pred-focus")).not.toContainText("14:00"); // 30% は圏外
  await expect(rows.nth(0)).toHaveAttribute("href", `/race/${rid(3, 2)}?tab=aiPrediction`);
  await expect(page.getByTestId("ai-pred-focus")).toContainText("結果を保証するものではありません");
});

test("今日の注目: 取得に失敗しても、ほかの節は消えず、失敗を出す", async ({ page }) => {
  await serve(page, { fail: true });
  await page.goto("/ai-prediction");
  await expect(page.getByTestId("ai-pred-focus")).toContainText("今日の注目を読み込めませんでした", { timeout: 30000 });
  await expect(page.getByTestId("ai-pred-picks")).toBeVisible();
});

for (const width of [375, 1440]) {
  test(`${width}px: 今日の注目は横にはみ出さない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await serve(page);
    await page.goto("/ai-prediction");
    await expect(page.getByTestId("ai-pred-focus-row").first()).toBeVisible({ timeout: 30000 });
    const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    expect(m.sw, "横にはみ出さない").toBeLessThanOrEqual(m.cw + 1);
  });
}
