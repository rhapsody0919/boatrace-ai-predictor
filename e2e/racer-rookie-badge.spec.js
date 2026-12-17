import { test, expect } from "./fixtures.js";

/**
 * 選手ページの見出しの新人の札（外枠の警報と同じ定義: 登録番号 > 5069 で、記録上のデビューから730日以内。オーナー 2026-12-17「B2 実線の丸い枠」）。
 * デビューの日は、公式の期別成績（racer_period_stats）の最も古い期の始まりを近似に使い、期の成績が無い選手は race_entries の最初の出走の日を使う。
 *   - デビューが今日から730日以内なら、級の隣に札「新人」と「?」を出す
 *   - 730日より前（期の成績が古い期から始まる選手を含む）なら札を出さない。登録番号が 5069 以下の選手には問い合わせもしない
 *   - 取得に失敗しても見出しは出し、札だけ出さない
 * デビューの日は今日に相対なので、2つの問い合わせを差し替える。5250 は録画にある登録番号 > 5069 の選手。
 */

// 先頭の試験は dev サーバーの初回の変換で30秒を超えうる（別の試験は通る）ので、待ちを長く取る
test.describe.configure({ timeout: 180_000 });
const WAIT = 90_000;
const RACER = "/racer/5250";

const PERIODS = "**/rest/v1/racer_period_stats*racer_id=eq.5250*starts=gt.0*order=calc_from.asc*limit=1*";
const ENTRIES = "**/rest/v1/race_entries*racer_id=eq.5250*order=race_id.asc*limit=1*";
const daysAgo = (n) => new Date(Date.now() - n * 86400e3 + 9 * 3600e3).toISOString().slice(0, 10);
const stub = (page, periods, entries) =>
  Promise.all([
    page.route(PERIODS, (route) => route.fulfill({ json: periods })),
    page.route(ENTRIES, (route) => route.fulfill({ json: entries })),
  ]);

test("公式の期の成績が730日以内の期から始まる選手には、新人の札が級の隣に出て、「?」で定義が読める", async ({ page }) => {
  await stub(page, [{ calc_from: daysAgo(100) }], []);
  await page.goto(RACER);
  await expect(page.locator(".rookie-badge")).toHaveText("新人", { timeout: WAIT });
  await expect(page.locator(".racer-profile-header-grade")).toBeVisible();
  await page.locator(".rookie-badge-wrap .term-hint__button").click();
  await expect(page.locator(".term-hint__popover")).toContainText("記録上のデビュー");
});

test("期の成績がまだ無い選手は、race_entries の最初の出走が730日以内なら札を出す", async ({ page }) => {
  await stub(page, [], [{ race_id: `${daysAgo(60)}-09-01` }]);
  await page.goto(RACER);
  await expect(page.locator(".rookie-badge")).toHaveText("新人", { timeout: WAIT });
});

test("公式の期の成績が730日より前の期から始まる選手（ベテラン）には札を出さない", async ({ page }) => {
  await stub(page, [{ calc_from: daysAgo(900) }], [{ race_id: `${daysAgo(100)}-09-01` }]);
  await page.goto(RACER);
  await expect(page.locator(".racer-profile-header-grade")).toBeVisible({ timeout: WAIT });
  await expect(page.locator(".rookie-badge")).toHaveCount(0);
});

test("期の成績が無く最初の出走も730日より前の選手には札を出さない", async ({ page }) => {
  await stub(page, [], [{ race_id: `${daysAgo(800)}-09-01` }]);
  await page.goto(RACER);
  await expect(page.locator(".racer-profile-header-grade")).toBeVisible({ timeout: WAIT });
  await expect(page.locator(".rookie-badge")).toHaveCount(0);
});

test("登録番号が 5069 以下の選手は問い合わせずに札を出さない", async ({ page }) => {
  let asked = false;
  await page.route("**/rest/v1/racer_period_stats*racer_id=eq.3941*starts=gt.0*order=calc_from.asc*limit=1*", (route) => {
    asked = true;
    return route.fallback();
  });
  await page.goto("/racer/3941");
  await expect(page.locator(".racer-profile-header-grade")).toBeVisible({ timeout: WAIT });
  await expect(page.locator(".rookie-badge")).toHaveCount(0);
  expect(asked).toBe(false);
});

test("新人の取得に失敗しても見出しは出て、札だけ出さない", async ({ page }) => {
  await page.route(PERIODS, (route) => route.abort());
  await page.route(ENTRIES, (route) => route.fulfill({ json: [] }));
  await page.goto(RACER);
  await expect(page.locator(".racer-profile-header-grade")).toBeVisible({ timeout: WAIT });
  await expect(page.locator(".rookie-badge")).toHaveCount(0);
});
