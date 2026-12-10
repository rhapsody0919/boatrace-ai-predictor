// 会場のページの PC（1200px 以上）は、レースカードを2列にして出走表の字を 13px 以上にする（オーナー承認 2026-12-10、PC の字の段 2026-12-09）。1199px 以下は今の3列
// 3列（カード約350px）だと表が @container の詰めに入り 10px（名前 10.5px・% 7.5px）になっていた。当てる所は VenueRaceListPage.css の @media (min-width: 1200px)
import { test, expect } from "../fixtures.js";

const URL = "/venue/2";

/** 1段目のカードの数・表の部分ごとの最小の字・表とページの横のはみ出し */
const measure = (page) =>
  page.evaluate(() => {
    const cards = [...document.querySelectorAll(".venue-race-list-container .race-grid > .race-card")];
    const top = cards.length ? Math.round(cards[0].getBoundingClientRect().top) : null;
    const minFont = (sel) => {
      const v = [...document.querySelectorAll(`.venue-race-list-container ${sel}`)]
        .filter((e) => e.getBoundingClientRect().width > 0)
        .map((e) => parseFloat(getComputedStyle(e).fontSize));
      return v.length ? Math.min(...v) : null;
    };
    return {
      firstRow: cards.filter((c) => Math.round(c.getBoundingClientRect().top) === top).length,
      value: minFont(".rcdt-table .drt-value"),
      label: minFont(".rcdt-label-cell"),
      name: minFont(".rcdt-name-th"),
      tableOverflow: Math.max(
        0,
        ...[...document.querySelectorAll(".venue-race-list-container .rcdt-table-wrapper")].map(
          (w) => w.scrollWidth - w.clientWidth,
        ),
      ),
      pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });

test.describe("レイアウト: 会場のページの PC のレースカード（2列・表 13px 以上）", () => {
  test("1200px 以上は2列で、出走表の値・ラベル・名前が 13px 以上、はみ出さない。1199px は3列", async ({ page }) => {
    test.skip(page.viewportSize().width < 1200, "PC の組で幅を変えて見る");
    await page.goto(URL, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".venue-race-list-container .rcdt-table").first()).toBeVisible({ timeout: 30000 });

    const pc = await measure(page);
    expect(pc.firstRow, "1段目のカードの数").toBe(2);
    for (const k of ["value", "label", "name"]) {
      expect(pc[k], `表の ${k} の字`).not.toBeNull();
      expect(pc[k], `表の ${k} の字`).toBeGreaterThanOrEqual(12.95);
    }
    expect(pc.tableOverflow, "出走表の横スクロール").toBeLessThanOrEqual(1);
    expect(pc.pageOverflow, "ページの横のはみ出し").toBeLessThanOrEqual(1);

    await page.setViewportSize({ width: 1199, height: 900 });
    await expect.poll(async () => (await measure(page)).firstRow).toBe(3);
  });
});
