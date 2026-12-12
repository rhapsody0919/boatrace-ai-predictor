// PC（1200px 以上）でトップのブログの札・読む時間・案内の説明（今日の一覧・イン崩れ注意度の入口）・SG の札が 13px 以上。1199px は今のまま、横にはみ出さない（オーナー承認 2026-12-09 の PC の字の段、12/12 の測り直しの B1）
// 当てる所は App.css・VenueGridPage.css・HomeCautionEntry.css・SgNowBanner.css の @media (min-width: 1200px)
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

// [セレクタ, 1199px の元の値]
const PARTS = [
  [".blog-preview-category", 12],
  [".blog-preview-meta", 12.8],
  [".home-digest-link__desc", 12],
  [".home-caution-entry__desc", 12],
  [".sg-now-banner__grade", 12.8],
];

test.describe("レイアウト: PC のトップの札・説明の字（2026-12-12） @blog", () => {
  test("トップ: ブログの札・読む時間・案内の説明・SG の札は 1200px 以上で 13px 以上、1199px は今のまま", async ({ page }) => {
    test.skip(page.viewportSize().width < 1200, "PC の組で幅を変えて見る");
    await page.goto("/", { waitUntil: "domcontentloaded" });
    for (const [sel] of PARTS) {
      await expect(page.locator(sel).first(), `${sel} が見える`).toBeVisible({ timeout: 30000 });
      expect(Math.min(...(await sizes(page, sel))), `${sel} の字`).toBeGreaterThanOrEqual(12.95);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await page.setViewportSize({ width: 1199, height: 800 });
    for (const [sel, px] of PARTS) expect(Math.max(...(await sizes(page, sel))), `${sel} の 1199px`).toBeCloseTo(px, 1);
  });
});
