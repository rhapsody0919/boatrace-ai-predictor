// 細いバナーはレース詳細（結果の出たレース）の移動の節の前にだけ、幅ごとの大きさ（1023px 以下は 320×50、1024px 以上は 336×280 を2つ）を先に取り、上下の押せる物から 40px 以上離して横にはみ出さない
// （オーナー 2026-12-07「T2 と R2」。src/components/AdSlot.jsx の raceMid。トップの homeMid は 2026-12-09 に 300×250 へ替えた＝ad-mid-rect-pages-layout.spec.js）
import { test, expect } from "../fixtures.js";

// AdSlot.jsx の番号と同じ値（オーナーが 12/8 に作成）
const RACE_MID = "4454298940";
const RACE = "/race/2026-09-29-16-12";

// [ページ, 番号, 枠の上にあるべき物, 枠の下にあるべき物]
const PLACES = [
  [RACE, RACE_MID, ".prediction-section", ".race-nav-card"],
];

test.describe("同意した端末", () => {
  test.use({ cookieConsent: "accepted" });

  for (const [path, slotId, above, below] of PLACES) {
    test(`${path}: 細いバナーを1つ、${above} の後・${below} の前に、幅に合う大きさで（ライト・ダーク）`, async ({ page }) => {
      test.skip(!slotId, "広告ユニットの番号が未設定（空の間は描かない）");
      const vw = page.viewportSize().width;
      const wide = vw >= 1024;
      const [w, h] = wide ? [336, 280] : [320, 50];
      for (const scheme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(path);
        await expect(page.locator(below).first()).toBeVisible();
        const banner = page.locator(`.ad-slot--banner ins.adsbygoogle[data-ad-slot="${slotId}"]`);
        await expect(banner).toHaveCount(wide ? 2 : 1);
        // 中身が後から読み込まれて伸びるので、枠と前後を同じ時点で測り、そろうまで待つ
        await expect
          .poll(() =>
            page.evaluate(
              ({ id, above, below }) => {
                const all = [...document.querySelectorAll(`.ad-slot--banner ins[data-ad-slot="${id}"]`)];
                const s = all[0].getBoundingClientRect();
                const last = all[all.length - 1].getBoundingClientRect();
                const a = document.querySelector(above).getBoundingClientRect();
                const b = document.querySelector(below).getBoundingClientRect();
                return {
                  w: s.width,
                  h: s.height,
                  inView: s.left >= 0 && last.right <= document.documentElement.clientWidth,
                  gapAbove: s.top - a.bottom >= 40,
                  gapBelow: b.top - s.bottom >= 40,
                };
              },
              { id: slotId, above, below },
            ),
          )
          .toEqual({ w, h, inView: true, gapAbove: true, gapBelow: true });
      }
    });
  }
});

test("同意していない端末には細いバナーを描かない", async ({ page }) => {
  for (const [path, , , below] of PLACES) {
    await page.goto(path);
    await expect(page.locator(below).first()).toBeVisible();
    await expect(page.locator(".ad-slot--banner")).toHaveCount(0);
  }
});
