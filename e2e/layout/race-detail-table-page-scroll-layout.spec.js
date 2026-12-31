// データ出走表と直前情報の表は、表の中で縦にスクロールさせずページと一緒に流し、艇番の行がヘッダーの下に残る
// （オーナー 2026-12-31「表の中でスクロールしないと下まで見れないがこのUIUXは微妙」）
import { test, expect } from "../fixtures.js";

const RACE = "/race/2026-09-29-16-12";
const TABS = [
  { id: "basic", table: ".data-race-table .drt-table" },
  { id: "beforeInfo", table: ".rbi-card .drt-table" },
];

for (const tab of TABS) {
  test(`表の中で縦にスクロールせず、艇番の行がヘッダーの下に残る（${tab.id}）`, async ({ page }, testInfo) => {
    test.slow();
    const widths = testInfo.project.name === "layout-mobile" ? [[375, 700], [393, 700], [430, 700], [768, 700], [844, 390]] : [null];
    for (const size of widths) {
      const width = size?.[0];
      if (size) await page.setViewportSize({ width, height: size[1] });
      await page.goto(RACE, { waitUntil: "domcontentloaded" });
      await page.locator(`.race-tabs-btn[data-tab-id="${tab.id}"]`).click({ timeout: 30000 });
      const table = page.locator(tab.table).first();
      await expect(table).toBeVisible({ timeout: 30000 });
      const wrap = table.locator("xpath=..");
      await expect(wrap).toHaveAttribute("data-page-head", "");
      const box = await wrap.evaluate((el) => ({
        v: el.scrollHeight - el.clientHeight,
        max: getComputedStyle(el).maxHeight,
        overflow: getComputedStyle(el).overflowY,
      }));
      expect(box, `${width}px: 表の箱が縦にスクロールしない`).toMatchObject({ max: "none", overflow: "visible" });
      // 表の下の方がヘッダーの下に来るまで流す
      await table.evaluate((el) => {
        const r = el.getBoundingClientRect();
        window.scrollTo(0, window.scrollY + r.bottom - 450);
      });
      await expect
        .poll(
          () =>
            table.evaluate((el) => {
              const header = document.querySelector(".app-header").getBoundingClientRect().bottom;
              const cells = [...el.tHead.rows[0].cells];
              return Math.max(...cells.map((c) => Math.abs(c.getBoundingClientRect().top - (header - 1))));
            }),
          { message: `${width}px: 艇番の行がヘッダーの直下` },
        )
        .toBeLessThanOrEqual(2);
      // 貼り付いた行の上に、後ろの字が出ない（ヘッダーと艇番の行の間に隙間が無い）
      const covered = await table.evaluate((el) => {
        const cell = el.tHead.rows[0].cells[2].getBoundingClientRect();
        const x = cell.left + cell.width / 2;
        return [cell.top + 2, cell.bottom - 2].map((y) => Boolean(document.elementFromPoint(x, y)?.closest("thead tr:first-child, .app-header")));
      });
      expect(covered, `${width}px: 艇番の行が本文の上に出る`).toEqual([true, true]);
      await expect(table).toHaveClass(/drt-head-stuck/);
      // 最後の行が下の固定の帯に隠れない位置まで流せる
      const hidden = await table.evaluate((el) => {
        const last = el.tBodies[0].rows[el.tBodies[0].rows.length - 1];
        last.scrollIntoView({ block: "center" });
        const nav = document.querySelector(".race-bottom-nav");
        const navTop = nav && getComputedStyle(nav).display !== "none" ? nav.getBoundingClientRect().top : window.innerHeight;
        return last.getBoundingClientRect().bottom - navTop;
      });
      expect(hidden, `${width}px: 最後の行が帯に隠れる`).toBeLessThanOrEqual(0);
    }
  });
}
