// PC（1200px 以上）でレース詳細のモーターの推移の出どころの札（「公式」）・会場内順位の母数「/60」・直前情報の展示タイムの図の「最速」と艇名の目盛りが 13px 以上。1199px は今のまま（オーナー承認 2026-12-09 の PC の字の段、2026-12-12 の PC の測り直しで 13px 未満と出た字）
// 当てる所は MotorTrendChart.css・MotorConditionChart.css の @media (min-width: 1200px) と、RaceBeforeInfoTabChart.jsx の useMinWidth(1200)
import { test, expect } from "../fixtures.js";

const RACE = "2026-09-29-16-12";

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

// [タブ, [セレクタ, 1199px の元の値]]
const CASES = [
  ["motor", [[".mtc-tag", 11], [".motor-venue-rank-total", 11]]],
  ["beforeInfo", [[".rbi-exhibition-fastest text:not(.recharts-label)", 11], [".rbi-chart-card .recharts-cartesian-axis-tick-value", 11]]],
];

test.describe("レイアウト: PC のレース詳細の小さい字（2026-12-12）", () => {
  for (const [tab, parts] of CASES) {
    test(`${tab} タブ: 1200px 以上で 13px 以上、1199px は今のまま`, async ({ page }) => {
      test.skip(page.viewportSize().width < 1200, "PC の組で幅を変えて見る");
      // 直前情報は URL の tab で開くと展示タイムの取得が録画とずれるので、ほかの試験と同じくタブを押して開く
      await page.goto(`/race/${RACE}`);
      await page.locator(`.race-tabs-btn[data-tab-id="${tab}"]`).first().click();
      for (const [sel] of parts) {
        await expect(page.locator(sel).locator("visible=true").first(), `${sel} が見える`).toBeVisible({ timeout: 30000 });
        await expect.poll(async () => Math.min(...(await sizes(page, sel))), { message: `${sel} の字` }).toBeGreaterThanOrEqual(12.95);
      }
      if (tab === "beforeInfo") {
        // 「最速」の字は、下の値の枠（rect）と 2px 以上空ける
        const gap = await page.evaluate(() => {
          const g = document.querySelector(".rbi-exhibition-fastest");
          const mark = g.querySelector("text:not(.recharts-label)").getBoundingClientRect();
          const box = g.querySelector("rect").getBoundingClientRect();
          return box.top - mark.bottom;
        });
        expect(gap, "「最速」と値の枠の間").toBeGreaterThanOrEqual(2);
        // 最速の艇の棒はいつも一番高いので、「最速」は図の上端で切れやすい
        const top = await page.evaluate(() => {
          const mark = document.querySelector(".rbi-exhibition-fastest text:not(.recharts-label)");
          return mark.getBoundingClientRect().top - mark.closest("svg").getBoundingClientRect().top;
        });
        expect(top, "「最速」の上端と図の上端の間").toBeGreaterThanOrEqual(0);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      await page.setViewportSize({ width: 1199, height: 800 });
      for (const [sel, px] of parts) {
        await expect.poll(async () => Math.max(...(await sizes(page, sel))), { message: `${sel} の 1199px` }).toBeCloseTo(px, 0);
      }
    });
  }
});
