// PC（1200px 以上）で /blog の分類の件数・/racers の並べ替えの ▼・選手ページの枠番別回収率の % の単位が 13px 以上。単位は数字より小さいまま、1199px は今のまま（オーナー承認 2026-12-09 の PC の字の段、12/12 の測り直しの B11・B12）
// 当てる所は Blog.css・RacerTable.css・RacerBoatReturns.css の @media (min-width: 1200px)
import { test, expect } from "../fixtures.js";

/** 見えている要素の字の大きさ（px） */
const sizes = (page, selector) =>
  page.evaluate(
    (sel) =>
      [...document.querySelectorAll(sel)]
        .filter((el) => el.getBoundingClientRect().width > 0)
        .map((el) => parseFloat(getComputedStyle(el).fontSize)),
    selector,
  );

// [ページ, セレクタ, 1199px の元の値]
const CASES = [
  ["/blog", ".blog-category-count", 12.16],
  ["/racers", ".racer-table-sort-arrow", 9.8],
  ["/racer/4320", ".rbr-unit", 12],
];

test.describe("レイアウト: PC の一覧・選手の小さい字（2026-12-12）", () => {
  for (const [url, sel, old] of CASES) {
    test(`${url}: ${sel} は 1200px 以上で 13px 以上、1199px は今のまま`, async ({ page }) => {
      test.skip(page.viewportSize().width < 1200, "PC の組で幅を変えて見る");
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await expect(page.locator(sel).first(), `${sel} が見える`).toBeVisible({ timeout: 30000 });
      expect(Math.min(...(await sizes(page, sel))), `${sel} の字`).toBeGreaterThanOrEqual(12.95);
      if (sel === ".rbr-unit") {
        // 単位は数字（同じセル）より小さい
        const cell = await page.locator(".rbr-table td:has(.rbr-unit)").first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
        expect(Math.max(...(await sizes(page, sel)))).toBeLessThan(cell);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      await page.setViewportSize({ width: 1199, height: 800 });
      expect(Math.max(...(await sizes(page, sel))), `${sel} の 1199px`).toBeCloseTo(old, 1);
    });
  }
});
