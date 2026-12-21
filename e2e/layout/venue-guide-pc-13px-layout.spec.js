// PC（1200px 以上）で会場ページの左の面の補足（「右は締切の時刻…」・決まり手）・レースカードの札（「返還艇あり」・締切の状態ほか）・/guide の会場番号が 13px 以上で、札は1段に収まる。1199px は今のまま（オーナー承認 2026-12-09 の PC の字の段、2026-12-12 の PC の測り直しで 13px 未満と出た字）
// 当てる所は VenueRaceListPage.css・RaceCardBadge.css・ContentHub.css の @media (min-width: 1200px)
import { test, expect } from "../fixtures.js";

/** 見えている要素の字の大きさ（px） */
const sizes = (page, selector) =>
  page.evaluate(
    (sel) =>
      [...document.querySelectorAll(sel)]
        .filter((el) => el.getBoundingClientRect().width > 0 && el.textContent.trim())
        .map((el) => parseFloat(getComputedStyle(el).fontSize)),
    selector,
  );

// [ページ, [セレクタ, 1199px の元の値（null は 1199px で見ない）]]
const CASES = [
  ["/venue/2", [[".vpc-rail__title small", null], [".vpc-rail__state small", null]]],
  ["/venue/11", [[".vpc-rail__state small", null], [".race-card-badge", 11.2]]],
  ["/guide", [[".guide-venue-code", 12]]],
];

test.describe("レイアウト: PC の会場ページ・ガイドの小さい字（2026-12-12）", () => {
  for (const [url, parts] of CASES) {
    test(`${url}: 1200px 以上で 13px 以上、1199px は今のまま`, async ({ page }) => {
      test.skip(page.viewportSize().width < 1200, "PC の組で幅を変えて見る");
      await page.goto(url, { waitUntil: "domcontentloaded" });
      for (const [sel] of parts) {
        await expect(page.locator(sel).locator("visible=true").first(), `${sel} が見える`).toBeVisible({ timeout: 30000 });
        expect(Math.min(...(await sizes(page, sel))), `${sel} の字`).toBeGreaterThanOrEqual(12.95);
      }
      if (parts.some(([sel]) => sel === ".race-card-badge")) {
        // 札の字を上げても、札の並びは取ってある高さに収まる（狭いカードは2段ぶんの min-height、ほかは1段）
        const over = await page.evaluate(() =>
          [...document.querySelectorAll(".race-card-badges")]
            .filter((box) => box.getBoundingClientRect().width > 0 && box.children.length > 0)
            .filter((box) => {
              const rows = new Set([...box.children].map((c) => Math.round(c.getBoundingClientRect().top))).size;
              const min = parseFloat(getComputedStyle(box).minHeight) || 0;
              return min > 0 ? box.getBoundingClientRect().height > min + 0.5 : rows > 1;
            }).length,
        );
        expect(over, "札が取ってある高さを越えたカード").toBe(0);
      }
      if (url === "/venue/2") {
        // 決まり手を 13px にしても、番号の列（2.4em、#4819）から「12R」ははみ出さない
        const cut = await page.evaluate(() =>
          [...document.querySelectorAll(".vpc-rail__no")].filter((el) => el.scrollWidth > el.clientWidth + 0.5).length,
        );
        expect(cut, "はみ出す番号").toBe(0);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      await page.setViewportSize({ width: 1199, height: 800 });
      for (const [sel, px] of parts) {
        if (px === null) continue;
        await expect.poll(async () => Math.max(...(await sizes(page, sel))), { message: `${sel} の 1199px` }).toBeCloseTo(px, 1);
      }
    });
  }
});
