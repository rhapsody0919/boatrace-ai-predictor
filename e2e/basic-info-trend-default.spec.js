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
