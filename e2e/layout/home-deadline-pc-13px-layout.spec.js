// PC（1200px 以上）でトップの締切の近いレース（締切予定・艇番・級）・崩れやすいレースの時刻・会場の一覧の 🌙 が 13px 以上。1199px は今のまま、横にはみ出さない（オーナー承認 2026-12-09 の PC の字の段、12/12 の測り直しの B1）
// 当てる所は UpcomingDeadlineRaces.css・TodaysVolatilityHighlights.css・VenueGridCard.css の @media (min-width: 1200px)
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

const PARTS = [
  ".upcoming-deadline__time-label",
  ".upcoming-deadline__boat",
  ".upcoming-deadline__racer-rank",
  ".volatility-highlights__time",
  ".venue-grid-card__time-icon",
];

test.describe("レイアウト: PC のトップの締切・時刻の字（2026-12-12）", () => {
  test("トップ: 締切予定・艇番・級・時刻・🌙 は 1200px 以上で 13px 以上、1199px は今のまま", async ({ page }) => {
    test.skip(page.viewportSize().width < 1200, "PC の組で幅を変えて見る");
    await page.goto("/", { waitUntil: "domcontentloaded" });
    for (const sel of PARTS) {
      await expect(page.locator(sel).first(), `${sel} が見える`).toBeVisible({ timeout: 30000 });
      expect(Math.min(...(await sizes(page, sel))), `${sel} の字`).toBeGreaterThanOrEqual(12.95);
    }
    // 艇番の箱は字より大きい（字が箱からはみ出さない）
    const box = await page.locator(".upcoming-deadline__boat").first().evaluate((el) => ({ w: el.clientWidth, sw: el.scrollWidth, h: el.clientHeight, sh: el.scrollHeight }));
    expect(box.sw, "艇番の箱の横").toBeLessThanOrEqual(box.w);
    expect(box.sh, "艇番の箱の縦").toBeLessThanOrEqual(box.h);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await page.setViewportSize({ width: 1199, height: 800 });
    // 1199px は元の値（艇番・🌙 0.7rem＝11.2px、級 0.75rem＝12px、締切予定・時刻 0.8rem＝12.8px）
    expect(Math.max(...(await sizes(page, ".upcoming-deadline__boat")))).toBeCloseTo(11.2, 1);
    expect(Math.max(...(await sizes(page, ".upcoming-deadline__racer-rank")))).toBeCloseTo(12, 1);
    expect(Math.max(...(await sizes(page, ".upcoming-deadline__time-label")))).toBeCloseTo(12.8, 1);
    expect(Math.max(...(await sizes(page, ".volatility-highlights__time")))).toBeCloseTo(12.8, 1);
    expect(Math.max(...(await sizes(page, ".venue-grid-card__time-icon")))).toBeCloseTo(11.2, 1);
  });
});
