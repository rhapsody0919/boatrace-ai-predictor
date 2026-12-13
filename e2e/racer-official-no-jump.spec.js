import { test, expect } from "./fixtures.js";

// 公式の期別成績の節: 行が届くまで空だと、届いた時に約800〜1000px 伸びて下の節が跳ねた（PC の CLS 0.15〜0.37）。
// 待ちの間も読み終わりと同じ題・表の頭を置く。0行の選手（新人・出走なし）は待ちの枠が縮んでも題と一言が残る。0行の CLS は racer-summary-no-jump.spec.js（成績・調子の待ちの枠と合わせて）で測る
test("期別成績の待ちの間、本物の題と表の頭の枠が出る", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route("**/rest/v1/racer_period_stats*", () => new Promise(() => {}));
  await page.goto("/racer/4320");
  const loading = page.locator(".racer-official-stats--loading");
  await expect(loading).toBeVisible({ timeout: 30000 });
  await expect(loading.locator("h2")).toContainText("の公式成績（期別・進入コース別）");
  await expect(loading).toHaveAttribute("aria-busy", "true");
  await expect(loading.locator(".racer-official-table thead th").first()).toBeVisible();
});

{
  test("期別成績が0行でも、節の題と一言が残る", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.route("**/rest/v1/racer_period_stats*", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
    );
    await page.goto("/racer/4320");
    await expect(page.locator(".racer-profile-loading")).toHaveCount(0, { timeout: 30000 });
    await expect(page.locator(".racer-official-stats--loading")).toHaveCount(0, { timeout: 30000 });
    const sec = page.locator(".racer-official-stats");
    await expect(sec.locator(".racer-official-block h3")).toHaveText("期別成績（公式）");
    await expect(sec).toContainText("公式の期別成績はまだありません");
  });
}
