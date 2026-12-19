// トップ・会場・/today の広告の枠は中身の後（ページの一番下）にだけ、高さ 250px（1024px 以上は 336×280 を2つ）を先に取って出し、同意の無い端末には出さない
// （オーナー 2026-12-06「日和の型」の2本目。src/components/AdSlot.jsx）
import { test, expect } from "../fixtures.js";

// [ページ, 枠の番号, 枠より上にあるべき中身]
const PAGES = [
  ["/", "7322653799", ".venue-grid-card--open, .venue-grid-card--closed"],
  ["/venue/2", "7435489383", ".race-grid"],
  ["/today", "9757245440", ".digest-grid"],
];

test.describe("同意した端末", () => {
  test.use({ cookieConsent: "accepted" });

  for (const [path, slotId, content] of PAGES) {
    test(`${path}: 中身の後に 300×250（1024px 以上は 336×280 を2つ）の枠を置く`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator(content).first()).toBeAttached();
      // 3ページとも途中に 300×250（.ad-slot--mid）もあるので、一番下の枠だけを数える（途中は ad-mid-rect-pages-layout.spec.js）
      const slot = page.locator(".ad-slot:not(.ad-slot--banner):not(.ad-slot--mid) ins.adsbygoogle");
      const wide = page.viewportSize().width >= 1024;
      await expect(slot).toHaveCount(wide ? 2 : 1);
      await expect(slot.first()).toHaveAttribute("data-ad-slot", slotId);
      // 中身が後から読み込まれて伸びるので、枠と中身を同じ時点で測り、そろうまで待つ
      await expect
        .poll(() =>
          page.evaluate((sel) => {
            const s = document.querySelector(".ad-slot:not(.ad-slot--banner):not(.ad-slot--mid) ins.adsbygoogle").getBoundingClientRect();
            const bottoms = [...document.querySelectorAll(sel)].map((el) => el.getBoundingClientRect().bottom);
            return { w: s.width, h: s.height, afterContent: s.top >= Math.max(...bottoms) };
          }, content),
        )
        .toEqual({ w: wide ? 336 : 300, h: wide ? 280 : 250, afterContent: true });
    });
  }

  test("/: 一番下の枠はトップの本文の最後の要素（途中に入らない）", async ({ page }) => {
    await page.goto("/");
    // 途中の 300×250 はオーナー 2026-12-09 の決定で別に置く（位置は ad-mid-rect-pages-layout.spec.js が見る）
    await expect(page.locator(".main-content > .ad-slot:not(.ad-slot--banner):not(.ad-slot--mid)")).toHaveCount(1);
    const wide = page.viewportSize().width >= 1024;
    expect(
      await page.evaluate(() => document.querySelector(".main-content").lastElementChild.className),
    ).toBe(wide ? "ad-slot ad-slot--end-pair" : "ad-slot");
  });
});

test("同意していない端末には3ページとも枠を描かない", async ({ page }) => {
  for (const [path, , content] of PAGES) {
    await page.goto(path);
    await expect(page.locator(content).first()).toBeAttached();
    await expect(page.locator(".ad-slot")).toHaveCount(0);
  }
});
