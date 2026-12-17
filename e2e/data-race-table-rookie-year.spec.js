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
    const tags = page.locator(".drt-grade .rookie-badge--cell:not(.rookie-badge--reserve)");
    await expect(tags).toHaveCount(2, { timeout: WAIT });
    await expect(tags).toHaveText(["2年目", "1年目"]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("375px: 札のある艇が1艇でもあれば、札の無い艇にも同じ高さの空きを取り、勝率の数字の段が6艇でそろう", async ({ page }) => {
  await page.route(LITE, (route) => route.fulfill({ json: ROWS }));
  await open(page, 375);
  await expect(page.locator(".drt-grade .rookie-badge--cell:not(.rookie-badge--reserve)")).toHaveCount(2, { timeout: WAIT });
  // 見えない札が札の無い4艇に付く（見えず、読み上げにも出ない）
  const reserve = page.locator(".drt-grade .rookie-badge--reserve");
  await expect(reserve).toHaveCount(4);
  await expect(reserve.first()).toBeHidden();
  // 級のセルの中身（級の札・札・勝率の数字）の高さが6艇とも同じ
  const heights = await page.locator(".drt-table tbody tr").first().locator("td .drt-value").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height)));
  expect(new Set(heights).size).toBe(1);
});

test("札のあるレースだけ空きを取る: 6艇とも札が無ければ見えない札を置かない", async ({ page }) => {
  await page.route(LITE, (route) => route.fulfill({ json: [ROW(3381, "60期"), ROW(5096, "100期"), ROW(9999, "132期")] }));
  await open(page, 375);
  await expect(page.locator(".drt-grade .racer-grade-badge").first()).toBeVisible({ timeout: WAIT });
  await expect(page.locator(".rookie-badge--cell")).toHaveCount(0);
});

test("新人の取得に失敗しても表は出て、札だけ出さない", async ({ page }) => {
  await page.route(LITE, (route) => route.abort());
  await open(page, 375);
  await expect(page.locator(".drt-grade .racer-grade-badge").first()).toBeVisible({ timeout: WAIT });
  await expect(page.locator(".rookie-badge--cell")).toHaveCount(0);
});
