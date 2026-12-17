// 推移の折れ線（TrendChart 系）と今節のスパークの字は、どの幅でも画面の上で目安以上（2026-12-17）。
// 目安: スマホ・タブレット（1023px 以下）は 11px、PC（1024px 以上）は 13px。表の線の流用で、グラフ用の根拠は無い。
// 2026-12-16 の実測: 375px で ST の推移が最小 7.5px・今節の推移が 8.8px、768〜1024px の今節のスパークが 8.9px。
// 原因は座標の幅を 343 に固定し、狭い枠で図ごと縮めていたこと（useChartWidth）。SVG の中の字は getScreenCTM の倍率を掛けて測る
import { test, expect } from "../fixtures.js";

const floorPx = (width) => (width >= 1024 ? 13 : 11);

/** 見えている推移の図ごとの、画面の上の字の最小・svg の外へはみ出した字 */
const measure = (page, checkCut) =>
  page.evaluate((checkCut) => {
    const outside = (b, box) => b.left < box.left - 2 || b.right > box.right + 2 || b.top < box.top - 2 || b.bottom > box.bottom + 2;
    const out = [];
    for (const svg of document.querySelectorAll("svg.trc-svg")) {
      const box = svg.getBoundingClientRect();
      if (box.width < 100 || box.height < 40 || getComputedStyle(svg).display === "none") continue;
      let min = Infinity;
      let who = "";
      const cut = [];
      for (const t of svg.querySelectorAll("text")) {
        const b = t.getBoundingClientRect();
        if (b.width === 0 || b.height === 0) continue;
        const m = t.getScreenCTM();
        const px = parseFloat(getComputedStyle(t).fontSize) * (m ? Math.hypot(m.a, m.b) : 1);
        if (px < min) {
          min = px;
          who = `${t.getAttribute("class") ?? "text"} ${t.textContent.trim().slice(0, 10)}`;
        }
        if (checkCut && outside(b, box)) cut.push(`${t.textContent.trim().slice(0, 12)}`);
      }
      out.push({ width: Math.round(box.width), min: Math.round(min * 10) / 10, who, cut });
    }
    return out;
  }, checkCut);

const open = async (page, path) => {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await expect(page.locator("svg.trc-svg").first()).toBeVisible({ timeout: 30000 });
  await page.waitForTimeout(800);
};

// checkCut=false: 選手ページの図の見出し・平均の札は master でも箱の外へ出る既存の物（今回の範囲外）なので、はみ出しは見ない
const check = async (page, label, checkCut = true) => {
  const floor = floorPx(page.viewportSize().width);
  const charts = await measure(page, checkCut);
  expect(charts.length, `${label}: 推移の図が見える`).toBeGreaterThan(0);
  for (const c of charts) {
    expect(c.min, `${label}（箱 ${c.width}px）の最小の字 ${c.who}`).toBeGreaterThanOrEqual(floor - 0.05);
    expect(c.cut, `${label}（箱 ${c.width}px）: 図の外へはみ出す字`).toEqual([]);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${label}: 横あふれ`).toBeLessThanOrEqual(1);
};

test.describe("レイアウト: 推移の折れ線の字（画面の上の大きさ）", () => {
  test("枠別（STの推移）", async ({ page }) => {
    await open(page, "/race/2026-09-29-16-12?tab=waku");
    await check(page, "枠別の推移");
  });

  test("今節（推移と ST・展示のスパーク）", async ({ page }) => {
    await open(page, "/race/2026-09-29-16-12?tab=meet");
    await check(page, "今節の推移");
    await open(page, "/race/2026-09-23-09-12?tab=meet");
    await check(page, "今節の推移（別のレース）");
  });

  test("選手ページ（走ごとの推移・期ごとの勝率）", async ({ page }) => {
    await open(page, "/racer/4320");
    await check(page, "選手の推移", false);
  });
});
