// 会場ページの PC の左の面の節の名前（.vpc-rail__stage）は、省略の「…」で切らず全文が見える（1440・1920px で 3px 切れていた）
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";

const LONG_STAGE = "ウインウイン５特別選抜戦ファイナル"; // 全角17字

test("会場ページの左の面: 節の名前は切れず全文が見える（長い名前も）", async ({ page }) => {
  test.skip(page.viewportSize().width < 1440, viewportSkipReason("1440px 以上だけの左の面"));
  await page.goto("/venue/2");
  const stages = page.locator(".vpc-rail__stage");
  await expect(stages.first()).toBeVisible({ timeout: 30000 });
  const clipped = () =>
    stages.evaluateAll((els) =>
      els.filter((e) => e.scrollWidth > e.clientWidth).map((e) => `${e.textContent}: ${e.scrollWidth}>${e.clientWidth}`),
    );
  expect(await clipped()).toEqual([]);
  // 7字の名前（録画の「ウインウイン５」）は2行に割れない（最初の列を 2.4em に詰めた）
  const sevenCharLines = await stages.evaluateAll((els) =>
    els
      .filter((e) => [...e.textContent.trim()].length === 7)
      .map((e) => `${e.textContent}: ${Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight))}`),
  );
  expect(sevenCharLines.length).toBeGreaterThan(0);
  expect(sevenCharLines.filter((s) => !s.endsWith(": 1"))).toEqual([]);
  // 長い名前でも切れない（折り返す）
  await stages.first().evaluate((e, text) => {
    e.textContent = text;
  }, LONG_STAGE);
  expect(await clipped()).toEqual([]);
  const rail = await page.locator(".venue-pc__rail").boundingBox();
  const box = await stages.first().boundingBox();
  expect(box.x + box.width).toBeLessThanOrEqual(rail.x + rail.width);
});
