// 記事: 目次が本文の後から本文の上へ足されて、本文を押し下げない（GSC のモバイルの CLS 不良、2026-12-09 に本番の 375px で 0.05）。
// 目次は本文の Markdown を描く途中の木から作り（src/pure/articleHeadings.js）、本文と同じ回に目次を出す
import { test, expect } from "../fixtures.js";

const PATH = "/blog/10000-races-analysis";
// CLS の「良」の上限 0.1 より小さい目安（根拠なし）。直す前は本文が約90px 下がった
const MAX_SHIFT = 0.02;

test(`${PATH} は目次が本文の後から足されず、layout-shift の合計が小さい @blog`, async ({ page }) => {
  await page.addInitScript(() => {
    window.__shift = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (!e.hadRecentInput) window.__shift += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto(PATH, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".blog-post-content h2").first()).toBeVisible({ timeout: 25000 });
  await page.waitForTimeout(1500);
  const shift = await page.evaluate(() => window.__shift);
  console.log(`layout-shift の合計: ${shift.toFixed(4)}`);
  expect(shift).toBeLessThan(MAX_SHIFT);
});
