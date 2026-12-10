// トップ・会場・/today の途中の広告は、本文の区切りに「広告」の札つきの 300×250 を1つ、上下の隣から 40px 以上離し、
// 一番下の枠より上に置き、同意の無い端末には描かない（オーナー 2026-12-09。src/components/AdSlot.jsx の homeMid・venueMid・todayMid）
import { test, expect } from "../fixtures.js";

// [ページ, 途中の枠の番号, 枠より上にあるべき中身, 枠のすぐ下の節の見出し（無ければ見ない）]
const PAGES = [
  ["/", "5356317079", "#today-venues", null],
  ["/venue/2", "8720152489", ".race-grid", null],
  // /today の .digest-grid は枠の上にも下にもあるので、上は題で見て、すぐ下が「逃げが堅い選手」の節であることを見る
  ["/today", "7808068055", ".morning-digest__title", "逃げが堅い選手"],
];

test.describe("同意した端末", () => {
  test.use({ cookieConsent: "accepted" });

  for (const [path, slotId, above, nextTitle] of PAGES) {
    test(`${path}: 途中に 300×250 を1つ、札つきで ${above} の後・一番下の枠の前に置く（ライト・ダーク）`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator(above).first()).toBeAttached();
      const mid = page.locator(".ad-slot--mid ins.adsbygoogle");
      await expect(mid).toHaveCount(1);
      await expect(mid).toHaveAttribute("data-ad-slot", slotId);
      await expect(page.locator(".ad-slot--mid .ad-slot__label")).toHaveText("広告");
      if (nextTitle) {
        await expect(page.locator(".ad-slot--mid + *").first()).toContainText(nextTitle);
      }
      for (const scheme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme: scheme });
        // 中身が後から読み込まれて伸びるので、枠と前後を同じ時点で測り、そろうまで待つ
        await expect
          .poll(() =>
            page.evaluate((above) => {
              const ins = document.querySelector(".ad-slot--mid ins.adsbygoogle");
              const box = ins.closest(".ad-slot");
              const s = ins.getBoundingClientRect();
              const b = box.getBoundingClientRect();
              const prev = box.previousElementSibling?.getBoundingClientRect();
              const next = box.nextElementSibling?.getBoundingClientRect();
              const aboveBottom = Math.max(...[...document.querySelectorAll(above)].map((el) => el.getBoundingClientRect().bottom));
              const end = document.querySelector(".ad-slot:not(.ad-slot--mid):not(.ad-slot--banner) ins.adsbygoogle");
              return {
                w: s.width,
                h: s.height,
                afterAbove: s.top >= aboveBottom,
                beforeEnd: !end || s.bottom <= end.getBoundingClientRect().top,
                gapAbove: !prev || b.top - prev.bottom >= 40,
                gapBelow: !next || next.top - b.bottom >= 40,
                inView: s.left >= 0 && s.right <= document.documentElement.clientWidth,
              };
            }, above),
          )
          .toEqual({ w: 300, h: 250, afterAbove: true, beforeEnd: true, gapAbove: true, gapBelow: true, inView: true });
      }
    });
  }
});

test("同意していない端末には3ページとも途中の枠を描かない", async ({ page }) => {
  for (const [path, , above] of PAGES) {
    await page.goto(path);
    await expect(page.locator(above).first()).toBeAttached();
    await expect(page.locator(".ad-slot--mid")).toHaveCount(0);
  }
});
