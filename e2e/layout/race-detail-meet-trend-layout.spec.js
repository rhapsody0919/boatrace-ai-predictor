// 今節タブの「6艇の今節の推移」: 1200px 以上は左に図・右に6艇の行の2列（オーナー 2026-12-04「左によっていてみづらい」の案1）、
// 1199px 以下は今までどおり縦に並ぶ。どの幅でもカードから横にあふれない
import { test, expect } from "../fixtures.js";

test("今節の推移: 1200px以上は図の右に6艇の行、1199px以下は図の下に行", async ({ page }) => {
  await page.goto("/race/2026-09-23-09-12?tab=meet", { waitUntil: "domcontentloaded" });
  const card = page.locator(".rmt-card").filter({ has: page.locator(".rmt-trend-rows") });
  await expect(card.locator(".trc-svg")).toBeVisible({ timeout: 30000 });
  for (const width of [1920, 1440, 1200, 1199, 1024, 375]) {
    await page.setViewportSize({ width, height: 900 });
    const m = await card.evaluate((el) => {
      const r = (s) => el.querySelector(s).getBoundingClientRect();
      const c = el.getBoundingClientRect();
      return { card: { left: c.left, right: c.right }, chart: r(".rmt-trend-chart"), rows: r(".rmt-trend-rows") };
    });
    if (width >= 1200) {
      expect(m.rows.left, `${width}px: 行は図の右`).toBeGreaterThanOrEqual(m.chart.right);
      expect(Math.abs(m.rows.top - m.chart.top), `${width}px: 行と図の上端`).toBeLessThanOrEqual(2);
      // 図は右の列を除いた幅いっぱい（左に寄らない）
      expect(m.card.right - m.rows.right, `${width}px: 右の空き`).toBeLessThanOrEqual(40);
    } else {
      expect(m.rows.top, `${width}px: 行は図の下`).toBeGreaterThanOrEqual(m.chart.bottom - 1);
    }
    for (const b of [m.chart, m.rows]) {
      expect(b.right, `${width}px: カードからあふれない`).toBeLessThanOrEqual(m.card.right + 1);
    }
  }
});
