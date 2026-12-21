import { test, expect } from "./fixtures.js";

// 出目分布の読み込み中も、読み終わりと同じ高さの場所を取る。「読み込み中」の1行だけだと、読み終わった時に
// 6艇のマスが入って伸び、下の説明の節（.info-section）が押し下げられた（CLS 0.09〜0.18、PC 幅の測り直し 12/12）
for (const width of [1280, 1440, 1920]) {
  test(`出目分布の読み込み中と読み終わりで、説明の節の位置が変わらない ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    let release;
    const gate = new Promise((r) => (release = r));
    await page.route(/\/api\/outcome-distribution|\/rest\/v1\/outcome_distribution/, async (route) => {
      await gate;
      await route.fallback();
    });
    await page.goto("/winning-technique?venue_code=8&tab=outcome", { waitUntil: "domcontentloaded" });
    const container = page.locator(".outcome-distribution-container");
    const info = page.locator(".info-section");
    await expect(container).toBeVisible({ timeout: 30000 });
    await expect(container.locator(".tfg-group-count")).toHaveCount(0);
    const docTop = (loc) => loc.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    const loading = await docTop(info);
    release();
    await expect(container.locator(".tfg-group-count").first()).toBeVisible({ timeout: 30000 });
    const loaded = await docTop(info);
    expect(Math.abs(loaded - loading), `読み込み中 ${loading} → 読み終わり ${loaded}`).toBeLessThanOrEqual(2);
  });
}
