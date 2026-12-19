// レース詳細の PC の右の列の広告（AdSlot の raceSide、オーナー 2026-12-07「日和の型」の右の列）は、右の列がある幅（1800px 以上）で
// 「レースの今」の面の下に 300×250 を1つだけ置き、面と重ならず、1799px 以下と同意の無い端末では描かない（CSS で隠した枠も残さない）
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";
import { OVERFLOW_TOLERANCE_PX } from "./helpers.js";

// 児島 2026-09-29 12R（確定済み。右の面は「レースの結果」）
const PATH = "/race/2026-09-29-16-12?tab=waku";
// src/components/AdSlot.jsx の AD_SLOTS.raceSide と同じ番号（AdSense の「レース詳細 右の列」）
const RACE_SIDE_SLOT = "1690133292";

const SIDE_AD = ".race-pc__side .ad-slot ins.adsbygoogle";

async function openRace(page) {
  await page.goto(PATH);
  await expect(page.locator(".race-tabs, [role='tablist']").first()).toBeVisible();
}

// 枠と面の位置（同じ時点で測る）
const measure = (page) =>
  page.evaluate((sel) => {
    const ad = document.querySelector(sel).getBoundingClientRect();
    const now = document.querySelector("[data-testid='race-pc-now']").getBoundingClientRect();
    const side = document.querySelector(".race-pc__side");
    const sideBox = side.getBoundingClientRect();
    return {
      w: ad.width,
      h: ad.height,
      belowNow: ad.top >= now.bottom,
      insideSide: ad.left >= sideBox.left && ad.right <= sideBox.right,
      // 右の列の中で切れていない（列の中のスクロールを要しない）
      notClipped: ad.bottom <= sideBox.bottom + 1 && side.scrollHeight <= side.clientHeight + 1,
    };
  }, SIDE_AD);

test.describe("同意した端末", () => {
  test.use({ cookieConsent: "accepted" });

  test("1920px: 右の列の「レースの今」の面の下に 300×250 を1つ、スクロールしても面と重ならない（ライト・ダーク）", async ({ page }) => {
    test.skip(page.viewportSize().width !== 1920, viewportSkipReason("1800px 以上だけの並び"));
    await openRace(page);
    await expect(page.getByTestId("race-pc-now")).toBeVisible();
    const ad = page.locator(SIDE_AD);
    await expect(ad).toHaveCount(1);
    await expect(ad).toHaveAttribute("data-ad-slot", RACE_SIDE_SLOT);
    // ページ全体の広告は右の列の 300×250 が1つと、一番下の枠（raceEnd）の 336×280 が2つ（途中の細いバナーは ad-mid-banner-layout.spec.js）
    await expect(page.locator(".ad-slot:not(.ad-slot--banner) ins.adsbygoogle")).toHaveCount(3);
    await expect(page.locator('.ad-slot ins.adsbygoogle[data-ad-slot="5430153476"]')).toHaveCount(2);
    const expected = { w: 300, h: 250, belowNow: true, insideSide: true, notClipped: true };
    for (const theme of ["light", "dark"]) {
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect.poll(() => measure(page)).toEqual(expected);
      // 右の列は貼り付く。下へ送っても枠は面の下のまま
      await page.mouse.wheel(0, 1200);
      await expect
        .poll(async () => (await page.locator(".race-pc__side").boundingBox()).y)
        .toBeLessThan(120);
      await expect.poll(() => measure(page)).toEqual(expected);
    }
    expect(
      await page.evaluate(
        (tol) => document.documentElement.scrollWidth <= window.innerWidth + tol,
        OVERFLOW_TOLERANCE_PX,
      ),
    ).toBe(true);
  });

  test("1800×900: 右の列の中で枠が切れない", async ({ page }) => {
    test.skip(page.viewportSize().width !== 1920, viewportSkipReason("1800px は 1920px の組で1回だけ見る"));
    await page.setViewportSize({ width: 1800, height: 900 });
    await openRace(page);
    await expect(page.locator(SIDE_AD)).toHaveCount(1);
    await expect
      .poll(() => measure(page))
      .toEqual({ w: 300, h: 250, belowNow: true, insideSide: true, notClipped: true });
  });

  test("1799px 以下は右の列の枠を描かない（隠した枠も残さない）", async ({ page }) => {
    test.skip(page.viewportSize().width >= 1800, viewportSkipReason("1799px 以下だけの並び"));
    await openRace(page);
    await expect(page.locator(".race-pc__side")).toHaveCount(0);
    // 広告はページの一番下の枠（raceEnd）だけが残る（1024px 以上は 336×280 が2つ、未満は 300×250 が1つ。途中の細いバナーは別）
    const big = page.locator(".ad-slot:not(.ad-slot--banner) ins.adsbygoogle");
    await expect(big).toHaveCount(page.viewportSize().width >= 1024 ? 2 : 1);
    await expect(big.first()).toHaveAttribute("data-ad-slot", "5430153476");
  });
});

test("同意していない端末は 1920px でも右の列に枠を描かない", async ({ page }) => {
  test.skip(page.viewportSize().width !== 1920, viewportSkipReason("1800px 以上だけの並び"));
  await openRace(page);
  await expect(page.getByTestId("race-pc-now")).toBeVisible();
  await expect(page.locator(".race-pc__side .ad-slot")).toHaveCount(0);
});
