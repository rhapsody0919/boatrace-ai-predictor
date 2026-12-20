import { test, expect, fetchRecorded } from "./fixtures.js";

/**
 * 「本日のデータ一覧」（/today）のカードの会場・Rの隣に、5号艇・6号艇アラートのあるレースだけ札を出す
 * （「崩れやすい」の札と同じ形、オーナー承認 2026-12-20）。アラートは outer_alert_predictions の行（帯がある艇）で、
 * その日1回の取得を全カードで共有する。録画の行の応答から最初のカードのレースを選び、その行だけにアラートを付ける。
 */
const DIGEST_FIXED_DATE = "2026-09-22";

test("/today: アラートのレースのカードだけ札を出す", async ({ page }) => {
  let target = null;
  await page.route("**/rest/v1/morning_digest_rows*", async (route) => {
    const response = await fetchRecorded(route);
    const rows = await response.json();
    target ??= rows.filter((r) => r.section === "nige").sort((a, b) => a.rank - b.rank)[0];
    await route.fulfill(response.fulfillOptions({ json: rows }));
  });
  await page.route("**/rest/v1/outer_alert_predictions*", (route) =>
    route.fulfill({ json: target ? [{ race_id: target.race_id, racer_ids: [1, 2, 3, 4, 5, 6], alert5_band: 2, alert6_band: null }] : [] }),
  );
  await page.goto(`/today?date=${DIGEST_FIXED_DATE}`);
  await expect(page.locator(".digest-card").first()).toBeVisible({ timeout: 30000 });
  const mine = page.locator(`.digest-card:has(a[href$="/race/${target.race_id}"])`).first();
  await expect(mine.getByTestId("outer-alert-badge-5")).toContainText("5号艇アラート", { timeout: 15000 });
  await expect(mine.getByTestId("outer-alert-badge-6")).toHaveCount(0);
  const marked = await page.locator('.digest-card [data-testid^="outer-alert-badge-"]').count();
  expect(marked).toBeGreaterThanOrEqual(1);
  // 札のあるカードは、アラートのレースのカードだけ（同じレースが別の節に出る数まで）
  const sameRace = await page.locator(`.digest-card:has(a[href$="/race/${target.race_id}"])`).count();
  expect(marked).toBe(sameRace);
});
