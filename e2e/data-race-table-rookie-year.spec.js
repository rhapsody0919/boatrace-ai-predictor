import { test, expect } from "./fixtures.js";

/**
 * データ出走表（基本情報タブ）の「級別・勝率」のセルの新人の札（公式の登録期から「1年目」「2年目」。判定は選手ページの札と同じ、オーナー 2026-12-17）。
 * 全選手の一覧（racer_profiles、検索と同じ取得）を差し替え、最新の期を 132 に固める。録画のレース 2026-09-27-02-11 の6艇は
 * 5096（130期=2年目）・5246（132期=1年目）・5410（128期=札なし）・3381・4466・4734（ベテラン）。
 *   - 札は該当の艇だけに出て、ほかの艇の列は変わらない（375px でも横にはみ出さない）
 *   - 取得に失敗しても表は出て、札だけ出さない
 */
test.describe.configure({ timeout: 180_000 });
const WAIT = 90_000;
const RACE = "/race/2026-09-27-02-11";
const LITE = "**/rest/v1/racer_profiles*order=racer_id*";
const ROW = (racer_id, registration_period) => ({ racer_id, name: "テスト選手", birth_date: "2000-01-01", registration_period });
const ROWS = [ROW(3381, "60期"), ROW(4466, "100期"), ROW(4734, "110期"), ROW(5096, "130期"), ROW(5246, "132期"), ROW(5410, "128期")];

async function open(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  await expect(page.locator(".drt-table")).toBeVisible({ timeout: WAIT });
}

for (const width of [375, 1440]) {
  test(`${width}px: 該当の艇の級のセルにだけ「2年目」「1年目」が出る`, async ({ page }) => {
    await page.route(LITE, (route) => route.fulfill({ json: ROWS }));
    await open(page, width);
    const tags = page.locator(".drt-grade .rookie-badge--cell");
    await expect(tags).toHaveCount(2, { timeout: WAIT });
    await expect(tags).toHaveText(["2年目", "1年目"]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("新人の取得に失敗しても表は出て、札だけ出さない", async ({ page }) => {
  await page.route(LITE, (route) => route.abort());
  await open(page, 375);
  await expect(page.locator(".drt-grade .racer-grade-badge").first()).toBeVisible({ timeout: WAIT });
  await expect(page.locator(".rookie-badge--cell")).toHaveCount(0);
});
