// 会場ページの 1200〜1439px（pc-zero 5/5、案A。取りまとめ 2026-12-06）。見出しの 1R〜12R をそのまま帯に使い（12R の帯は足さない）、
// 要約は1行目だけ、ご意見は見出しの行の右の札にして浮いたボタンを消す。1440px 以上・1199px 以下は出さない
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";
import { OVERFLOW_TOLERANCE_PX } from "./helpers.js";

const PATH = "/venue/12";

async function openVenue(page) {
  await page.goto(PATH);
  await expect(page.locator(".race-card").first()).toBeVisible({ timeout: 30000 });
}

for (const width of [1200, 1280, 1439]) {
  test(`pc-zero 5/5: ${width}px は見出しの 1R〜12R を帯に、要約は1行目だけ、ご意見は見出しの行の札`, async ({ page }) => {
    test.skip(page.viewportSize().width !== 1440, viewportSkipReason("1200〜1439px は 1440px の組で見る"));
    await page.setViewportSize({ width, height: 800 });
    await openVenue(page);
    // 12R の帯・左の面は足さない（見出しの 1R〜12R と同じ行が2段並ぶのを避ける）
    await expect(page.getByTestId("venue-pc-rail")).toHaveCount(0);
    await expect(page.locator(".venue-meet-heading__races")).toBeVisible();
    // 要約は1行目だけ見せる（決まり手の行は本文のコース別の節）
    const summary = page.getByTestId("venue-summary-lines");
    await expect(summary.locator("p").first()).toBeVisible();
    await expect(summary.locator(".venue-summary-lines__techniques")).toBeHidden();
    // ご意見は見出しの行の右、戻るのリンクの左。浮いたボタンは出さない
    const fb = page.getByTestId("venue-band-feedback");
    await expect(fb).toBeVisible();
    const fbBox = await fb.boundingBox();
    const back = await page.locator(".page-header .back-link").boundingBox();
    expect(fbBox.x + fbBox.width).toBeLessThanOrEqual(back.x);
    await expect(page.locator(".site-fb-btn")).toBeHidden();
    expect(
      await page.evaluate(
        (tol) => document.documentElement.scrollWidth <= window.innerWidth + tol,
        OVERFLOW_TOLERANCE_PX,
      ),
    ).toBe(true);
  });
}

test("pc-zero 5/5: 1199px 以下・1440px 以上はご意見の札を出さない", async ({ page }) => {
  test.skip(page.viewportSize().width >= 1200 && page.viewportSize().width < 1440, viewportSkipReason("帯の外の幅"));
  await openVenue(page);
  await expect(page.getByTestId("venue-band-feedback")).toHaveCount(0);
});
