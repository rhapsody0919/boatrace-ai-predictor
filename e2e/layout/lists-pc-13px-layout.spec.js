// PC（1200px 以上）で /blog の分類の件数・/racers の並べ替えの ▼・選手ページの枠番別回収率の % の単位が 13px 以上。単位は数字より小さいまま、1199px は今のまま（元の em の比のまま。オーナー承認 2026-12-09 の PC の字の段、2026-12-12 の PC の測り直しで 13px 未満と出た字）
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

// [ページ, セレクタ, 1199px の元の値（親の字に対する比。どれも em で書かれている）, 先に開く折りたたみ]
const CASES = [
  ["/blog", ".blog-category-count", 0.8],
  ["/racers", ".racer-table-sort-arrow", 0.7],
  ["/racer/4320", ".rbr-unit", 0.8, ".rbr-fold > summary"],
];

/** 下の節は見えてから描かれるので、要素が出るまで下へ送る（狭い幅向けの隠れた写しがあるので、見えている物だけを見る） */
async function scrollUntil(page, sel) {
  for (let i = 0; i < 30 && !(await page.locator(sel).locator("visible=true").count()); i++) {
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(300);
  }
  await page.locator(sel).locator("visible=true").first().scrollIntoViewIfNeeded();
}

/** 1つ目の要素の字の、親の字に対する比 */
const ratio = (page, sel) =>
  page.locator(sel).locator("visible=true").first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize) / parseFloat(getComputedStyle(el.parentElement).fontSize));

test.describe("レイアウト: PC の一覧・選手の小さい字（2026-12-12） @blog", () => {
  for (const [url, sel, old, fold] of CASES) {
    test(`${url}: ${sel} は 1200px 以上で 13px 以上、1199px は今のまま`, async ({ page }) => {
      test.skip(page.viewportSize().width < 1200, "PC の組で幅を変えて見る");
      await page.goto(url, { waitUntil: "domcontentloaded" });
      if (fold) {
        await scrollUntil(page, fold);
        await page.locator(fold).first().click();
      }
      await scrollUntil(page, sel);
      await expect(page.locator(sel).locator("visible=true").first(), `${sel} が見える`).toBeVisible({ timeout: 30000 });
      expect(Math.min(...(await sizes(page, sel))), `${sel} の字`).toBeGreaterThanOrEqual(12.95);
      if (sel === ".rbr-unit") {
        // 単位は数字（同じセル）より小さい
        const cell = await page.locator(".rbr-table td:has(.rbr-unit)").locator("visible=true").first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
        expect(Math.max(...(await sizes(page, sel)))).toBeLessThan(cell);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      await page.setViewportSize({ width: 1199, height: 800 });
      expect(await ratio(page, sel), `${sel} の 1199px は元の em のまま`).toBeCloseTo(old, 2);
    });
  }
});
