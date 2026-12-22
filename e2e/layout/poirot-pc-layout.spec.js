// PC（1200px 以上）の /poirot: 列を本文の骨組み（1088〜1200px）へ広げ、図の字を含む見えている字を 13px 以上にする
// （2026-12-16 の実測: 列 880px 固定で 1440px の右に約 400px 空き、見える字の 41% が 13px 未満、最小 8px。SVG の図は viewBox を箱に縮めるので字も縮む。docs/reference/design-system.md の PC の字の段）。1199px 以下は変えない
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";

/** 見えている字を持つ要素の、画面の上の字の大きさ（px）。svg の中は画面への倍率を掛ける */
const smallTexts = (page) =>
  page.evaluate(() => {
    const out = [];
    const walker = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.nodeValue.trim()) continue;
      const el = n.parentElement;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === "hidden") continue;
      const svg = el.closest("svg");
      const m = svg && el.getScreenCTM ? el.getScreenCTM() : null;
      const px = parseFloat(getComputedStyle(el).fontSize) * (m ? Math.hypot(m.a, m.b) : 1);
      if (px < 12.95) out.push(`${px.toFixed(1)}px ${el.tagName} ${n.nodeValue.trim().slice(0, 20)}`);
    }
    return out;
  });

test.describe("レイアウト: /poirot の PC の列と字（2026-12-16）", () => {
  test("1200px 以上で列が 1088px 以上、見える字に 13px 未満が無い（図の字・折りたたみの中も）", async ({ page }) => {
    test.skip(page.viewportSize().width < 1200, viewportSkipReason("PC の組で見る"));
    await page.goto("/poirot", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".explanation-diagram svg").first()).toBeVisible({ timeout: 30000 });
    const width = await page.locator(".poirot-container").evaluate((el) => el.getBoundingClientRect().width);
    expect(width, "列の幅").toBeGreaterThanOrEqual(1088);
    expect(await smallTexts(page), "13px 未満の字（閉じた状態）").toEqual([]);
    await page.locator(".explanation-details > summary").click();
    expect(await smallTexts(page), "13px 未満の字（折りたたみを開いた状態）").toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  });

  test("PC で一番狭い 1200px でも 13px 未満が無い", async ({ page }) => {
    test.skip(page.viewportSize().width < 1200, viewportSkipReason("PC の組で見る"));
    await page.setViewportSize({ width: 1200, height: 900 });
    await page.goto("/poirot", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".explanation-diagram svg").first()).toBeVisible({ timeout: 30000 });
    await page.locator(".explanation-details > summary").click();
    expect(await smallTexts(page), "13px 未満の字").toEqual([]);
  });

  test("1199px は今のまま（列は 880px 以下）", async ({ page }) => {
    test.skip(page.viewportSize().width < 1200, viewportSkipReason("PC の組で幅を変えて見る"));
    await page.setViewportSize({ width: 1199, height: 900 });
    await page.goto("/poirot", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".poirot-container")).toBeVisible({ timeout: 30000 });
    const width = await page.locator(".poirot-container").evaluate((el) => el.getBoundingClientRect().width);
    expect(width, "列の幅").toBeLessThanOrEqual(880);
  });
});
