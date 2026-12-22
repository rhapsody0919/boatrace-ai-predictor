// PC（1200px 以上）で px の直書きのため小さかった字（トップの会場の一覧のカード・ロゴの下の一言・図のヒント・F の札）が 13px 以上。1199px 以下は今のまま、横にはみ出さない（オーナー承認 2026-12-09 の PC の字の段）
// 当てる所は VenueGridCard.css・Header.css・TrendChart.css・FlyingBadge.css の @media (min-width: 1200px)
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";

/** 見えている要素の字の大きさ（px）。無ければ空 */
const sizes = (page, selector) =>
  page.evaluate(
    (sel) =>
      [...document.querySelectorAll(sel)]
        .filter((el) => el.getBoundingClientRect().width > 0)
        .map((el) => parseFloat(getComputedStyle(el).fontSize)),
    selector,
  );

const overflow = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe("レイアウト: PC の px の直書きの字（2026-12-09 の字の段）", () => {
  test("トップ: 会場の一覧のカードとロゴの一言は 1200px 以上で 13px 以上、1199px は今のまま", async ({ page }) => {
    test.skip(page.viewportSize().width < 1200, viewportSkipReason("PC の組で幅を変えて見る"));
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".venue-grid-card__name").first()).toBeVisible({ timeout: 30000 });
    const parts = [".venue-grid-card__name", ".venue-grid-card__title, .venue-grid-card__next-race, .venue-grid-card__closed-label, .venue-grid-card__finished", ".logo-tagline"];
    for (const sel of parts) {
      const px = await sizes(page, sel);
      expect(px.length, `${sel} が見える`).toBeGreaterThan(0);
      expect(Math.min(...px), `${sel} の字`).toBeGreaterThanOrEqual(12.95);
    }
    // 締切の時刻は名前より大きい（一番見たい値の優位を保つ）
    const time = await sizes(page, ".venue-grid-card__next-time");
    if (time.length) expect(Math.min(...time)).toBeGreaterThan(Math.max(...(await sizes(page, ".venue-grid-card__name"))));
    expect(await overflow(page), "ページの横のはみ出し").toBeLessThanOrEqual(1);
    await page.setViewportSize({ width: 1199, height: 800 });
    // 1199px は元の値（節の題 0.6rem＝9.6px・ロゴの一言 0.68rem＝10.88px）
    expect(Math.max(...(await sizes(page, ".venue-grid-card__title")))).toBeCloseTo(9.6, 1);
    expect(Math.max(...(await sizes(page, ".logo-tagline")))).toBeCloseTo(10.88, 1);
  });

  test("レース詳細: F の札は 1200px 以上で 13px 以上", async ({ page }) => {
    test.skip(page.viewportSize().width < 1200, viewportSkipReason("PC の幅だけ"));
    await page.goto("/race/2026-10-09-20-09?tab=basic", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".flying-badge").first()).toBeVisible({ timeout: 30000 });
    const px = await sizes(page, ".flying-badge");
    expect(Math.min(...px), "F の札の字").toBeGreaterThanOrEqual(12.95);
    expect(await overflow(page), "ページの横のはみ出し").toBeLessThanOrEqual(1);
  });

  test("今節: 図のヒントは 1200px 以上で 13px 以上", async ({ page }) => {
    test.skip(page.viewportSize().width < 1200, viewportSkipReason("PC の幅だけ"));
    await page.goto("/race/2026-09-23-09-12?tab=meet", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".trc-tiphint").first()).toBeVisible({ timeout: 30000 });
    const px = await sizes(page, ".trc-tiphint");
    expect(Math.min(...px), "図のヒントの字").toBeGreaterThanOrEqual(12.95);
  });
});
