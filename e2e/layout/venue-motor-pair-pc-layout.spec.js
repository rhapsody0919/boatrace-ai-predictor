// 会場のページの「今節のモーター」は 1200px 以上で、開催の有無に関わらず表と推移の図を横に並べる（オーナー承認 2026-12-11）。1199px 以下は縦に積む
// 前は左の面（.venue-pc、1440px 以上でその日のレースがあるときだけ）の下だけに効き、開催の無い日（録画では桐生 /venue/01）は表と図が縦に積まれ右半分が空いていた
import { test, expect } from "../fixtures.js";

const pairOf = (page) =>
  page.evaluate(() => {
    const kids = [...document.querySelectorAll(".venue-race-list-container .vmm-card > .vmm-pair > *")].map((e) => {
      const b = e.getBoundingClientRect();
      return { left: b.left, right: b.right, top: b.top, width: b.width };
    });
    return {
      kids,
      hasRail: !!document.querySelector(".venue-pc"),
      pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });

test.describe("レイアウト: 会場のページの今節のモーターの PC の並び", () => {
  for (const [label, path, rail] of [
    ["開催の無い日（桐生）", "/venue/01", false],
    ["開催の日（住之江）", "/venue/12", null],
  ]) {
    test(`${label}: 1200px 以上は表と図が横、1199px と 375px は縦`, async ({ page }) => {
      test.skip(page.viewportSize().width < 1200, "PC の組で幅を変えて見る");
      test.setTimeout(120000);
      await page.goto(path, { waitUntil: "domcontentloaded" });
      // 開催の日はモーターの節が画面に入ってから読み込まれるので、下まで少しずつ下げる
      const pair = page.locator(".venue-race-list-container .vmm-card > .vmm-pair > *");
      for (let i = 0; i < 30 && (await pair.count()) < 2; i += 1) {
        await page.mouse.wheel(0, 800);
        await page.waitForTimeout(400);
      }
      await expect(page.locator(".venue-race-list-container .vmm-card > .vmm-pair > *")).toHaveCount(2, { timeout: 60000 });

      for (const w of [page.viewportSize().width, 1280, 1200]) {
        await page.setViewportSize({ width: w, height: 900 });
        // 図の列は表を追う間だけ貼り付く（sticky）ので、並びの上端は貼り付く前（並びの上端が画面の上から 100px）で測る（H5、オーナー承認 2026-12-13）
        // スクロール0 では開催の日（住之江）で並びの子が取れなかった（2026-12-13 の手元の再生）
        await page.evaluate((sel) => {
          const top = document.querySelector(sel).getBoundingClientRect().top + window.scrollY;
          window.scrollTo(0, Math.max(0, top - 100));
        }, ".venue-race-list-container .vmm-card > .vmm-pair");
        await page.waitForTimeout(300);
        const m = await pairOf(page);
        if (rail === false) expect(m.hasRail, "開催の無い日は左の面が無い").toBe(false);
        const [table, chart] = m.kids;
        expect(Math.abs(table.top - chart.top), `${w}px の表と図の上端`).toBeLessThan(2);
        expect(table.right, `${w}px の表は図の左`).toBeLessThanOrEqual(chart.left);
        expect(chart.width, `${w}px の図の幅`).toBeGreaterThanOrEqual(319);
        expect(m.pageOverflow).toBeLessThanOrEqual(0);
      }
      for (const w of [1199, 375]) {
        await page.setViewportSize({ width: w, height: 900 });
        await page.waitForTimeout(300);
        const m = await pairOf(page);
        const [table, chart] = m.kids;
        expect(chart.top, `${w}px は図が表の下`).toBeGreaterThan(table.top + 10);
        expect(m.pageOverflow).toBeLessThanOrEqual(0);
      }
    });
  }
});
