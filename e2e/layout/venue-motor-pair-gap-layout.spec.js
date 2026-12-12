// 会場のページの「今節のモーター」は PC で表と推移の図が横に並ぶ。表は19〜44機で縦に長く、図は縦が固定（280）なので、図の下が空いていた（PC の空きの点検 A3）。
// 図の列を sticky（上端 64px）にし、表を下へ追う間ずっと図が隣に見え続けるようにする。図は表の枠（.vmm-pair）の下へは出ない。1199px 以下は縦に積むので見ない
import { test, expect } from "../fixtures.js";

const SEL = ".venue-race-list-container .vmm-card > .vmm-pair";

const stuck = async (page, label) => {
  const pairTop = await page.evaluate((sel) => {
    const p = document.querySelector(sel);
    return p.getBoundingClientRect().top + window.scrollY;
  }, SEL);
  const tableH = await page.evaluate((sel) => document.querySelector(sel).children[0].getBoundingClientRect().height, SEL);
  // 貼り付く間（表の上端から図の高さ分を引いた範囲）の中ほどと、表の終わり際（図は表の枠の下端で止まる）
  await page.evaluate((y) => window.scrollTo(0, y), pairTop + 150);
  await page.waitForTimeout(300);
  const mid = await page.evaluate((sel) => {
    const p = document.querySelector(sel);
    const chart = p.children[1].getBoundingClientRect();
    return { chartTop: chart.top, pairTop: p.getBoundingClientRect().top };
  }, SEL);
  expect(Math.abs(mid.chartTop - 64), `${label}: 表の途中でも図の上端が 64px 付近に残る（pair 上端 ${Math.round(mid.pairTop)}px）`).toBeLessThanOrEqual(8);
  await page.evaluate((y) => window.scrollTo(0, y), pairTop + tableH - 200);
  await page.waitForTimeout(300);
  const end = await page.evaluate((sel) => {
    const p = document.querySelector(sel);
    const chart = p.children[1].getBoundingClientRect();
    return { chartBottom: chart.bottom, pairBottom: p.getBoundingClientRect().bottom };
  }, SEL);
  expect(end.chartBottom, `${label}: 図の下端は表の枠の下端より下へ出ない`).toBeLessThanOrEqual(end.pairBottom + 1);
};

test.describe("レイアウト: 会場のページの今節のモーターの図が表の隣に残る（PC）", () => {
  test("1280・1440・1920px で、表の中ほどまでスクロールしても図が隣に見え続ける（畳んだ表・開いた表）", async ({ page }) => {
    test.skip(page.viewportSize().width < 1200, "PC の組で幅を変えて見る");
    test.setTimeout(240000);
    await page.goto("/venue/2", { waitUntil: "domcontentloaded" });
    const pair = page.locator(`${SEL} > *`);
    for (let i = 0; i < 40 && (await pair.count()) < 2; i += 1) {
      await page.mouse.wheel(0, 800);
      await page.waitForTimeout(400);
    }
    await expect(pair).toHaveCount(2, { timeout: 60000 });
    for (const w of [1280, 1440, 1920]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.waitForTimeout(600);
      await stuck(page, `${w}px 畳んだ表`);
    }
    await page.locator(".vmm-more").click();
    for (const w of [1280, 1440, 1920]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.waitForTimeout(600);
      await stuck(page, `${w}px 開いた表`);
    }
  });
});
