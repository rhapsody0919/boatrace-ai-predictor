// PC（1200px 以上）で /winning-technique の注・艇ごとの札・帯の %、/outcome-distribution の率の %、/accuracy の帯の %、/grandprix の推移の目盛りが 13px 以上で、帯の % は区切りの箱からはみ出さない。1199px は今のまま（オーナー承認 2026-12-09 の PC の字の段、2026-12-12 の PC の測り直しで 13px 未満と出た字）
// 当てる所は WinningTechniqueChart.css・TrifectaGrid.css・InCautionLevelRow.css・GrandPrixPeriodOverlay.css の @media (min-width: 1200px)
import { test, expect } from "../fixtures.js";

/** 見えている要素の画面の上の字の大きさ（px）。svg の中は画面への倍率を掛ける */
const sizes = (page, selector) =>
  page.evaluate(
    (sel) =>
      [...document.querySelectorAll(sel)]
        .filter((el) => el.getBoundingClientRect().width > 0 && el.textContent.trim())
        .map((el) => {
          const fs = parseFloat(getComputedStyle(el).fontSize);
          const m = el.closest("svg") && el.getScreenCTM ? el.getScreenCTM() : null;
          return m ? fs * Math.hypot(m.a, m.b) : fs;
        }),
    selector,
  );

// [ページ, セレクタたち, 1199px の元の値]
const CASES = [
  ["/winning-technique", [[".wt-base", 12.8], [".wt-rate-note", 12.8], [".wt-boat-rate-label", 12], [".wt-boat-rate-count", 12], [".wt-share-bars .recharts-label-list text", 12]]],
  ["/outcome-distribution", [[".tfg-pct small", null]]],
  ["/accuracy", [[".icl-seg", 11]]],
  ["/grandprix", [[".gpo-tick", 10]]],
];

test.describe("レイアウト: PC の分析のページの小さい字（2026-12-12）", () => {
  for (const [url, parts] of CASES) {
    test(`${url}: 1200px 以上で 13px 以上、1199px は今のまま`, async ({ page }) => {
      test.skip(page.viewportSize().width < 1200, "PC の組で幅を変えて見る");
      await page.goto(url, { waitUntil: "domcontentloaded" });
      for (const [sel] of parts) {
        await expect(page.locator(sel).first(), `${sel} が見える`).toBeVisible({ timeout: 30000 });
        expect(Math.min(...(await sizes(page, sel))), `${sel} の字`).toBeGreaterThanOrEqual(12.95);
      }
      if (url === "/accuracy") {
        // 帯の区切りの % は箱からはみ出さない（帯は overflow: hidden なので、はみ出すと字が切れる）
        const cut = await page.evaluate(() =>
          [...document.querySelectorAll(".icl-seg")].filter((el) => el.textContent.trim() && el.scrollWidth > el.clientWidth + 0.5).length,
        );
        expect(cut, "切れる帯の %").toBe(0);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      // PC で帯が一番狭い 1200px でも、帯の中の字は区切りの幅に収まる（visual-designer 12/13）
      await page.setViewportSize({ width: 1200, height: 800 });
      if (url === "/accuracy") {
        await expect
          .poll(() =>
            page.evaluate(() =>
              [...document.querySelectorAll(".icl-seg")].filter((el) => el.textContent.trim() && el.scrollWidth > el.clientWidth + 0.5).length,
            ),
          )
          .toBe(0);
      }
      if (url === "/winning-technique") {
        // 字の中心を含む区切りの幅より字が広いものを数える（recharts は幅を変えると描き直すので待つ）
        await expect
          .poll(() =>
            page.evaluate(() => {
              const segs = [...document.querySelectorAll(".wt-share-bars .recharts-bar-rectangle")].map((el) => el.getBoundingClientRect());
              return [...document.querySelectorAll(".wt-share-bars .recharts-label-list text")].filter((el) => {
                const r = el.getBoundingClientRect();
                const cx = r.x + r.width / 2;
                const cy = r.y + r.height / 2;
                const seg = segs.find((s) => s.left <= cx && cx <= s.right && s.top <= cy && cy <= s.bottom);
                return !seg || r.width > seg.width + 0.5;
              }).length;
            }),
          )
          .toBe(0);
      }
      await page.setViewportSize({ width: 1199, height: 800 });
      for (const [sel, px] of parts) {
        if (px === null) continue;
        expect(Math.max(...(await sizes(page, sel))), `${sel} の 1199px`).toBeCloseTo(px, 0);
      }
    });
  }
});
