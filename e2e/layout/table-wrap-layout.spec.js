// 表の艇番・見出しの語は途中で割らない（監査 2026-12-16）。375px で /winning-technique の「1号艇」が「1号/艇」、/racer/* の会場別・枠番別・条件別の見出し「出走数」が「出走/数」と折れた
// 当てる所は WinningTechniqueChart.css（.winning-technique-table）と RacerPerformanceStats.css（.racer-return-rate-table）。字の大きさは変えない
import { test, expect } from "../fixtures.js";

// 表の中の各セルの行数（range の矩形の上端が何通りあるか）
const linesOf = (locator) =>
  locator.evaluateAll((cells) =>
    cells.map((cell) => {
      const range = document.createRange();
      range.selectNodeContents(cell);
      const tops = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
      return { text: cell.textContent.trim(), lines: tops.size };
    }),
  );

const broken = (cells) => cells.filter((c) => c.lines > 1).map((c) => c.text);

test.describe("レイアウト: 表の艇番・見出しは割れない（2026-12-16）", () => {
  for (const tab of ["", "?tab=extime", "?tab=topstart"]) {
    test(`/winning-technique${tab}: 枠番の列（1号艇・枠番）は1行`, async ({ page }) => {
      await page.goto(`/winning-technique${tab}`, { waitUntil: "domcontentloaded" });
      const table = page.locator(".winning-technique-table").first();
      await expect(table).toBeAttached({ timeout: 60000 });
      // 表は「表で見る」の折りたたみの中（棒の図が先）。開いて測る
      await page.evaluate(() => document.querySelectorAll("details.wt-table-details").forEach((d) => { d.open = true; }));
      await expect(table).toBeVisible();
      const cells = await linesOf(table.locator("tbody td:first-child, thead th:first-child"));
      expect(cells.length, "枠番の列のセル").toBeGreaterThan(1);
      expect(broken(cells), "2行以上に折れた枠番の列").toEqual([]);
      // 割らない代わりに右が黙って切れてはいけない（手がかり無しの横スクロールにしない）
      const clipped = await table.evaluate((el) => {
        const box = el.closest(".table-wrapper");
        return box.scrollWidth - box.clientWidth;
      });
      expect(clipped, "表が包みからはみ出さない").toBeLessThanOrEqual(1);
    });
  }

  test("/racer/4320: 会場別・枠番別・条件別の表の見出しは1行", async ({ page }) => {
    await page.goto("/racer/4320", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".racer-return-rate-table").first()).toBeVisible({ timeout: 60000 });
    // 折りたたみの中の表も測る
    await page.evaluate(() => document.querySelectorAll("details").forEach((d) => { d.open = true; }));
    const heads = await linesOf(page.locator(".racer-return-rate-table thead th"));
    expect(heads.length, "見出しのセル").toBeGreaterThan(3);
    expect(broken(heads), "2行以上に折れた見出し").toEqual([]);
  });
});
