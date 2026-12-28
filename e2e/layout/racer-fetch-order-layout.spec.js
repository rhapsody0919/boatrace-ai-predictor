// 選手ページ: 残りの取得を土台の後に回しても、届いた節に押し下げられず layout-shift の合計が小さい。
// どの取得も 400ms 遅らせ、土台が画面に出てから残りが後で届く状態を作る
import { test, expect } from "../fixtures.js";

const DELAY_MS = 400;

test("取得が遅いときも、選手ページの layout-shift の合計が 0.1 未満", async ({ page }) => {
  await page.addInitScript(() => {
    window.__cls = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.route("**/rest/v1/**", async (route) => {
    await new Promise((r) => setTimeout(r, DELAY_MS));
    await route.fallback();
  });
  const starts = [];
  page.on("request", (r) => {
    if (r.url().includes("/rest/v1/")) starts.push({ url: r.url(), at: Date.now() });
  });
  await page.goto("/racer/4320");
  await expect(page.locator(".racer-profile-header h1")).toBeVisible({ timeout: 40000 });
  const nameAt = Date.now();
  await expect(page.locator(".racer-performance-stats th").first()).toBeVisible({ timeout: 40000 });
  const statsAt = Date.now();
  await page.waitForTimeout(6000);
  const cls = await page.evaluate(() => window.__cls);
  const baseAt = starts.find((s) => /racer_profiles/.test(s.url)).at;
  const statsStart = starts.find((s) => /racer_aggregated_stats/.test(s.url)).at;
  console.log(
    `CLS ${cls.toFixed(4)} / 名前が出るまで ${nameAt - baseAt}ms / 成績の取得の開始 ${statsStart - baseAt}ms / 成績の表が出るまで ${statsAt - baseAt}ms`,
  );
  expect(cls).toBeLessThan(0.1);
});
