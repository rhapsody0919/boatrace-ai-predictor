import { test, expect } from "./fixtures.js";

/**
 * 選手ページの見出しの新人の札（公式の登録期から「1年目」「2年目」。オーナー 2026-12-17）。
 * 最新の期（全選手の登録期の最大値）とその1つ前は1年目、2〜3期前は2年目、4期以上前・期なし・プロフィールに行なしは札を出さない。
 * 全選手の一覧（racer_profiles、検索と同じ取得）を差し替え、最新の期を 140 に固める。5250 は録画にある選手。
 *   - 札と「?」（登録期・年目・期が替わった直後のずれ）が読める
 *   - 取得に失敗しても見出しは出し、札だけ出さない
 */

// 先頭の試験は dev サーバーの初回の変換で30秒を超えうる（別の試験は通る）ので、待ちを長く取る
test.describe.configure({ timeout: 180_000 });
const WAIT = 90_000;
const RACER = "/racer/5250";
const LITE = "**/rest/v1/racer_profiles*order=racer_id*";
const ROW = (racer_id, registration_period) => ({ racer_id, name: "テスト選手", birth_date: "2000-01-01", registration_period });
const stubRacers = (page, me) =>
  page.route(LITE, (route) =>
    route.fulfill({ json: [ROW(3941, "43期"), ...(me ? [me] : []), ROW(9999, "140期")] }),
  );

for (const [period, want] of [
  ["140期", "1年目"],
  ["139期", "1年目"],
  ["138期", "2年目"],
  ["137期", "2年目"],
]) {
  test(`最新の期が 140 のとき、${period}の選手の札は「${want}」`, async ({ page }) => {
    await stubRacers(page, ROW(5250, period));
    await page.goto(RACER);
    await expect(page.locator(".rookie-badge")).toHaveText(want, { timeout: WAIT });
    await expect(page.locator(".racer-profile-header-grade")).toBeVisible();
  });
}

test("「?」で登録期・年目・警報の新人とのずれ・期が替わった直後のずれが読める", async ({ page }) => {
  await stubRacers(page, ROW(5250, "138期"));
  await page.goto(RACER);
  await expect(page.locator(".rookie-badge")).toHaveText("2年目", { timeout: WAIT });
  // 札の高さは隣の級の札にそろう（line-height を持たず行の高さまで伸びる。visual-designer 2026-12-17）
  const heightOf = (sel) => page.locator(sel).first().evaluate((el) => el.getBoundingClientRect().height);
  expect(Math.abs((await heightOf(".rookie-badge")) - (await heightOf(".racer-profile-header-grade")))).toBeLessThanOrEqual(2);
  await page.locator(".rookie-badge-wrap .term-hint__button").click();
  const pop = page.locator(".term-hint__popover");
  await expect(pop).toContainText("138期");
  await expect(pop).toContainText("2年目");
  await expect(pop).toContainText("5号艇・6号艇のアラート");
  await expect(pop).toContainText("1期ぶん長く出る");
});

for (const [name, me] of [
  ["4期前（136期）", ROW(5250, "136期")],
  ["ベテラン（43期）", ROW(5250, "43期")],
  ["登録期が空", ROW(5250, null)],
  ["プロフィールの一覧に行が無い", null],
]) {
  test(`${name}の選手には札を出さない`, async ({ page }) => {
    await stubRacers(page, me);
    await page.goto(RACER);
    await expect(page.locator(".racer-profile-header-grade")).toBeVisible({ timeout: WAIT });
    await expect(page.locator(".rookie-badge")).toHaveCount(0);
  });
}

test("新人の取得に失敗しても見出しは出て、札だけ出さない", async ({ page }) => {
  await page.route(LITE, (route) => route.abort());
  await page.goto(RACER);
  await expect(page.locator(".racer-profile-header-grade")).toBeVisible({ timeout: WAIT });
  await expect(page.locator(".rookie-badge")).toHaveCount(0);
});
