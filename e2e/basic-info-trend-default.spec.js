import { test, expect } from "./fixtures.js";

// 基本情報タブは開いた最初から、今の値の棒の下に推移の図を出す（オーナー 2026-12-12「時系列のグラフはデフォルトで表示」）。
// 2択の札は無く、図は今の値の下に縦に並び、高さは 375 で 180・PC で 200（今の値と1画面に収める。visual-designer 12/12）
const RACE = "/race/2026-09-21-02-05";

for (const [width, height, chartH] of [
  [375, 812, 180],
  [1440, 900, 200],
]) {
  test(`押さずに今の値の下に推移の図が出る ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(RACE);
    await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
    const tab = page.locator(".race-basic-info-tab");
    await expect(tab.locator(".rbit-bar-row").first()).toBeVisible({ timeout: 30000 });
    await expect(tab.locator(".trc-tab")).toHaveCount(0);

    // 勝率（既定）は公式の期ごとの段の図
    const trend = tab.locator(".rbit-trend");
    await expect(trend.locator(".rbit-trend-head .trc-title")).toHaveText("勝率の推移（公式の期ごと）");
    const svg = trend.locator(".trc-svg");
    await expect(svg).toBeVisible({ timeout: 30000 });
    const bars = await tab.locator(".rbit-bar-row").last().boundingBox();
    const box = await svg.boundingBox();
    expect(box.y, "推移は今の値の棒の下").toBeGreaterThan(bars.y + bars.height);

    // 走ごとの線の図は低くする（viewBox の高さ）
    await tab.locator(".rbit-chip", { hasText: "3連対率" }).first().click();
    await expect(trend.locator(".rbit-trend-head .trc-title")).toHaveText("3連対率の推移（直近30走ごと）");
    await expect(tab.locator(".rbit-bar-row").first()).toBeVisible();
    const vb = await trend.locator(".trc-svg").first().getAttribute("viewBox", { timeout: 30000 });
    expect(Number(vb.split(" ")[3]), "線の図の高さ").toBe(chartH);
  });
}

test("推移の艇の札を押すと太線が替わり、上の棒の行は開かず、推移は画面の同じ所に残る", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  const tab = page.locator(".race-basic-info-tab");
  await expect(tab.locator(".rbit-bar-row").first()).toBeVisible({ timeout: 30000 });
  const trend = tab.locator(".rbit-trend");
  await expect(trend.locator(".trc-svg")).toBeVisible({ timeout: 30000 });
  const boat4 = trend.locator(".trc-boat", { hasText: "4" }).first();
  await boat4.scrollIntoViewIfNeeded();
  const before = await trend.evaluate((el) => el.getBoundingClientRect().top);
  await boat4.click();
  await expect(boat4).toHaveAttribute("aria-pressed", "true");
  await expect(tab.locator('.rbit-bar-row[aria-expanded="true"]')).toHaveCount(0);
  const after = await trend.evaluate((el) => el.getBoundingClientRect().top);
  expect(Math.abs(after - before), "推移の位置が動かない").toBeLessThan(4);
});

test("推移の題に、推移にも効く絞り込みの範囲を出す（勝率は公式の期別成績の範囲）", async ({ page }) => {
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  const tab = page.locator(".race-basic-info-tab");
  const head = tab.locator(".rbit-trend-head");
  await expect(head.locator(".trc-title")).toHaveText("勝率の推移（公式の期ごと）", { timeout: 30000 });
  await expect(head.locator(".rbit-trend-scope")).toHaveText("半年ごとの期別成績（公式・全レース）");

  await tab.locator(".rbit-chip", { hasText: "3連対率" }).first().click();
  await expect(head.locator(".trc-title")).toHaveText("3連対率の推移（直近30走ごと）");
  await expect(head.locator(".rbit-trend-scope")).toHaveCount(0);
  await tab.locator(".rbit-chip", { hasText: "当地" }).first().click();
  await expect(head.locator(".trc-title")).toHaveText("3連対率（当地全レース）の推移（直近30走ごと）");
});
