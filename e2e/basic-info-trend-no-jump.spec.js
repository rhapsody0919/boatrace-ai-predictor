import { test, expect } from "./fixtures.js";

// 推移の読み込み中も、読み終わった後と同じ高さの場所を取る。「読み込み中」の1行だけだと、読み終わった時に
// 約400px 伸びて、下の6艇の表（名前の下の☆）が跳ねた（推移を既定で出した #4771 の後、favorites-race-table が赤）
const RACE = "/race/2026-09-29-16-12";

for (const width of [375, 768, 1440]) {
  test(`推移の読み込み中と読み終わりで、推移の節の高さが変わらない ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    // 勝率の段の元（期別成績）を遅らせ、読み込み中の形を確実に見る
    let release;
    const gate = new Promise((r) => (release = r));
    await page.route("**/rest/v1/racer_period_stats*", async (route) => {
      await gate;
      await route.fallback();
    });
    await page.goto(RACE);
    await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
    const trend = page.locator(".rbit-trend");
    await expect(trend.locator(".trc-loading-box")).toBeVisible({ timeout: 30000 });
    const loading = (await trend.boundingBox()).height;
    release();
    await expect(trend.locator(".trc-loading-box")).toHaveCount(0, { timeout: 30000 });
    await expect(trend.locator(".tl-frame .trc-svg")).toBeVisible();
    const loaded = (await trend.boundingBox()).height;
    expect(Math.abs(loaded - loading), `読み込み中 ${loading} → 読み終わり ${loaded}`).toBeLessThanOrEqual(2);
  });
}
