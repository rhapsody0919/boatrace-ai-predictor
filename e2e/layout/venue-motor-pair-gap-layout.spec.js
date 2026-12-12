// 会場のページの「今節のモーター」は PC で表と推移の図が横に並ぶ。図は高さが固定（280）で、19機の表（約870px）より約380px 短く、図の下が空いていた（PC の空きの点検 A3）。
// 図の高さを表に近づけ、横に並ぶ2列の高さの差を 140px 以下にする（上限を超えて縦に伸ばすと線が間延びするので、差は0にしない）。1199px 以下は縦に積むので見ない
import { test, expect } from "../fixtures.js";

const heights = (page) =>
  page.evaluate(() => {
    const [table, chart] = [...document.querySelectorAll(".venue-race-list-container .vmm-card > .vmm-pair > *")].map((e) => e.getBoundingClientRect());
    return { table: table.height, chart: chart.height, tableTop: table.top, chartTop: chart.top };
  });

test.describe("レイアウト: 会場のページの今節のモーターの表と図の高さ（PC）", () => {
  test("1280・1440・1920px で、表の下に図の高さの差が大きく残らない", async ({ page }) => {
    test.skip(page.viewportSize().width < 1200, "PC の組で幅を変えて見る");
    test.setTimeout(180000);
    await page.goto("/venue/2", { waitUntil: "domcontentloaded" });
    const pair = page.locator(".venue-race-list-container .vmm-card > .vmm-pair > *");
    for (let i = 0; i < 40 && (await pair.count()) < 2; i += 1) {
      await page.mouse.wheel(0, 800);
      await page.waitForTimeout(400);
    }
    await expect(pair).toHaveCount(2, { timeout: 60000 });
    for (const w of [1280, 1440, 1920]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.waitForTimeout(800);
      const m = await heights(page);
      expect(Math.abs(m.tableTop - m.chartTop), `${w}px は横に並ぶ`).toBeLessThan(2);
      expect(m.table - m.chart, `${w}px の表 ${Math.round(m.table)}px と図 ${Math.round(m.chart)}px の高さの差`).toBeLessThanOrEqual(140);
      expect(m.chart, `${w}px の図は表より高くならない`).toBeLessThanOrEqual(m.table + 1);
    }
  });
});
