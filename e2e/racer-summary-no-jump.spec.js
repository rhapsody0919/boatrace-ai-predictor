import { test, expect } from "./fixtures.js";

// 要約の読み込み中は 120px の空のカードで、読み終わり（425〜446px）との差で下の節が約300px 押し下げられた
// （PC の CLS 0.15〜0.34）。読み込み中も本物の題と今の級の枠を置く。期別成績が0行の選手の CLS は、期別成績の待ちの枠
// （racer-official-no-jump.spec.js の部品）と合わせた結果なので、3本の枝をそろえた状態でだけ 0.1 を切る
test("要約の読み込み中に、本物の題と今の級の枠が出る", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route("**/rest/v1/racer_period_stats*", () => new Promise(() => {}));
  await page.goto("/racer/4320");
  const loading = page.locator(".racer-summary--loading");
  await expect(loading).toBeVisible({ timeout: 30000 });
  await expect(loading.locator("h2.racer-summary__title")).toContainText("の級と、それを決めた成績");
  await expect(loading.locator(".racer-summary__box")).toHaveCount(1);
  await expect(loading).toHaveAttribute("aria-busy", "true");
  const box = await loading.boundingBox();
  expect(box.height, "読み込み中の要約の高さ").toBeGreaterThan(200);
});

// 成績・調子の読み込み中の枠は、PC では読み終わり（数千px）の手前の高さを取り、届いた時に下の節
// （ニュース等）が画面の外へ押し出されて跳ねない（期別成績が0行の選手で CLS 0.15）
test("成績・調子の読み込み中の枠が、PC で 24rem（384px）以上の高さを取る", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // 選手の基本の取得（プロフィール・級・ニュース）だけ通し、成績の取得は止める
  await page.route("**/rest/v1/**", (route) => {
    const url = route.request().url();
    if (/racer_profiles|racer_news|race_entries\?select=grade(%2C|,)race_id/.test(url)) return route.fallback();
    return new Promise(() => {});
  });
  await page.goto("/racer/4320");
  const stats = page.locator(".racer-performance-stats--loading");
  await expect(stats).toBeVisible({ timeout: 30000 });
  const box = await stats.boundingBox();
  expect(box.height, "成績・調子の読み込み中の高さ").toBeGreaterThanOrEqual(384);
});
