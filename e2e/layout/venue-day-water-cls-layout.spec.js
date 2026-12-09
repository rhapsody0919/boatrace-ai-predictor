// 会場ページ（過去の日・全て終わった本日）: 一覧の上の「この日の水面傾向」が遅れて届いても、出走表の一覧が押し下げられない
// （GSC のモバイルの CLS 不良、2026-12-09 に本番の 375px で 0.14＋見出しの段で 0.09 を測った）。
// 直した後は、カードの取得中に 375px で約490px を先に取り、見出しの段・要約・カードは一覧の読み込みの後にまとめて出す。
// 水面の取得（race_conditions）だけを 1.5秒遅らせる。高さを先に取るのは 767px 以下だけ（広い幅は高さが違う）
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";

const PAGE = "/races/2026-09-24/1";
// CLS の「良」の上限 0.1 より小さい目安（根拠なし）
const MAX_SHIFT = 0.02;

test("この日の水面傾向が遅れて届いても、375px の layout-shift の合計が小さい", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) > 767, viewportSkipReason("高さを先に取るのは 767px 以下だけ"));
  await page.addInitScript(() => {
    window.__shift = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (!e.hadRecentInput) window.__shift += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.route("**/rest/v1/race_conditions*", async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    return route.fallback();
  });
  await page.goto(PAGE, { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("venue-day-water-card")).toBeVisible({ timeout: 25000 });
  await page.waitForTimeout(1500);
  const shift = await page.evaluate(() => window.__shift);
  console.log(`layout-shift の合計: ${shift.toFixed(4)}`);
  expect(shift).toBeLessThan(MAX_SHIFT);
});
