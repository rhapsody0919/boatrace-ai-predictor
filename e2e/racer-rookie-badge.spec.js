import { test, expect } from "./fixtures.js";

/**
 * 選手ページの見出しの新人の札（記録上のデビューから2年以内、外枠の警報と同じ定義。オーナー 2026-12-17「B2 実線の丸い枠」）。
 *   - rookie_daily に今日から730日以内の first_run_date があれば、級の隣に札「新人」と「?」を出す。「?」の中に最初に走った日を書く
 *   - 行が無い（新人でない）選手には札を出さない
 *   - 取得に失敗しても見出しは出し、札だけ出さない
 * rookie_daily は朝の生成が書く表で録画に無いので、API を差し替える。
 */

// 先頭の試験は dev サーバーの初回の変換で30秒を超えうる（別の試験は通る）ので、待ちを長く取る
test.describe.configure({ timeout: 180_000 });
const WAIT = 90_000;

const racerRoute = (page, handler) => page.route("**/rest/v1/rookie_daily*", handler);

test("新人の札は級の隣に出て、「?」を開くと最初に走った日が読める", async ({ page }) => {
  await racerRoute(page, (route) =>
    route.fulfill({ json: [{ first_run_date: "2026-05-03" }] }),
  );
  await page.goto("/racer/3941");
  const badge = page.locator(".rookie-badge");
  await expect(badge).toHaveText("新人", { timeout: WAIT });
  await expect(page.locator(".racer-profile-header-grade")).toBeVisible();
  await page.locator(".rookie-badge-wrap .term-hint__button").click();
  await expect(page.locator(".term-hint__popover")).toContainText("2026年5月3日");
});

test("新人でない選手には札を出さない", async ({ page }) => {
  await racerRoute(page, (route) => route.fulfill({ json: [] }));
  await page.goto("/racer/3941");
  await expect(page.locator(".racer-profile-header-grade")).toBeVisible({ timeout: WAIT });
  await expect(page.locator(".rookie-badge")).toHaveCount(0);
});

test("新人の取得に失敗しても見出しは出て、札だけ出さない", async ({ page }) => {
  await racerRoute(page, (route) => route.abort());
  await page.goto("/racer/3941");
  await expect(page.locator(".racer-profile-header-grade")).toBeVisible({ timeout: WAIT });
  await expect(page.locator(".rookie-badge")).toHaveCount(0);
});
