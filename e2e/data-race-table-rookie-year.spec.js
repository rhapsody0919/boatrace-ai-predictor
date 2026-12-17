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

test("375px: 札・F・L の印の段数が艇ごとに違っても、級の行の勝率の数字は6艇とも同じ高さにそろう", async ({ page }) => {
  await page.route(LITE, (route) => route.fulfill({ json: ROWS }));
  // 1号艇に F1、2号艇に F2・L1、3号艇に F1（新人は1・2号艇）
  await page.route("**/rest/v1/race_entries*select=boat_number%2Cwin_rate*", (route) =>
    route.fulfill({
      json: [1, 2, 3, 4, 5, 6].map((n) => ({ boat_number: n, win_rate: 5, local_win_rate: 5, global_2rate: 30, local_2rate: 30, global_3rate: 45, local_3rate: 45, f_count: [1, 2, 1, 0, 0, 0][n - 1], l_count: n === 2 ? 1 : 0 })),
    }),
  );
  await open(page, 375);
  await expect(page.locator(".drt-grade .rookie-badge--cell")).toHaveCount(2, { timeout: WAIT });
  await expect(page.locator(".drt-grade [class*=flying]").first()).toBeVisible({ timeout: WAIT });
  const bottoms = await page.locator(".drt-table tbody tr").first().locator("td .drt-value").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().bottom)));
  expect(bottoms).toHaveLength(6);
  expect(new Set(bottoms).size).toBe(1);
});

test("新人の取得に失敗しても表は出て、札だけ出さない", async ({ page }) => {
  await page.route(LITE, (route) => route.abort());
  await open(page, 375);
  await expect(page.locator(".drt-grade .racer-grade-badge").first()).toBeVisible({ timeout: WAIT });
  await expect(page.locator(".rookie-badge--cell")).toHaveCount(0);
});
