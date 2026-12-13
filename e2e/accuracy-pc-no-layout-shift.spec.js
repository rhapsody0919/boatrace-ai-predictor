import { test, expect } from "./fixtures.js";

/**
 * /accuracy の PC（1280・1440・1920px）で、イン崩れ注意度の実績が読み終わっても、下の「旧モデルの月別成績」へのリンクとフッターが
 * 画面の中で押し出されない（読み込みの間の跳ね）。以前は読み込み中が1行だけで、読み終わると 0.18〜0.27 の CLS が出た（PC の測り直し 2026-12-12）。
 * 集計の取得を止めて読み込み中を見てから放し、その間の layout-shift を足す。線 0.1 は Google の「良い」の線（目安）
 */
for (const width of [1280, 1440, 1920]) {
  test(`${width}px: /accuracy は読み込みの後も下のリンクとフッターが跳ねない`, async ({
    page,
  }) => {
    let release;
    const gate = new Promise((r) => (release = r));
    await page.route("**/rest/v1/accuracy_cache*", async (route) => {
      await gate;
      await route.fallback();
    });
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => {
      window.__cls = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries())
          if (!e.hadRecentInput) window.__cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto("/accuracy");
    await expect(page.locator(".ica[aria-busy='true']")).toBeVisible({
      timeout: 30000,
    });
    const before = await page.evaluate(() => window.__cls);
    release();
    await expect(page.locator(".ica-split")).toBeVisible({ timeout: 30000 });
    await page.waitForTimeout(1000);
    const shift = (await page.evaluate(() => window.__cls)) - before;
    expect(shift, "読み終わりの跳ね（CLS の増え）").toBeLessThan(0.1);
  });
}
