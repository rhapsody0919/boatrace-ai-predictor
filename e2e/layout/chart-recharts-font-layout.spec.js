// 分析系の recharts の図（決まり手の構成比・選手の技の構成）の字は、どの幅でも画面の上で目安以上（2026-12-17）。
// 目安: スマホ・タブレット（1023px 以下）は 11px、PC（1024px 以上）は 13px。表の線の流用で、グラフ用の根拠は無い。
// 2026-12-16 の実測: 1024px 以下で決まり手の構成比が 12px、選手の技の構成が 11px。
// 直前情報の展示タイムの図（RaceBeforeInfoTabChart、768〜1199px で 11px）は手元の録画にデータが無く、この試験では見ていない。
// 加えて、選手の技の構成は 375px で艇名の目盛りが重なって見えた。SVG の字は getScreenCTM の倍率を掛けて測る
import { test, expect } from "../fixtures.js";

// 決まり手の構成比の棒の中の字は 1199px 以下 12px・1200px 以上 13px で固定されている既存の試験（analysis-pc-13px-layout）があるので、1024〜1199px は 12px を下限にする
const floorPx = (width) => (width >= 1200 ? 13 : width >= 1024 ? 12 : 11);

/** 見えている recharts の図ごとの、画面の上の字の最小・箱の外へはみ出した字・回していない字同士の重なり */
const measure = (page) =>
  page.evaluate(() => {
    const outside = (b, box) => b.left < box.left - 2 || b.right > box.right + 2 || b.top < box.top - 2 || b.bottom > box.bottom + 2;
    const crosses = (a, c) =>
      Math.min(a.right, c.right) - Math.max(a.left, c.left) > 1 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 1;
    const read = (t) => {
      const m = t.getScreenCTM();
      return {
        b: t.getBoundingClientRect(),
        px: parseFloat(getComputedStyle(t).fontSize) * (m ? Math.hypot(m.a, m.b) : 1),
        label: t.textContent.trim().slice(0, 12),
        // 回した字（斜めの目盛り）は外接の四角が重なっても字は重ならないので、重なりは回していない字だけで見る
        flat: !m || Math.abs(m.b) < 0.01,
      };
    };
    const summarize = (svg) => {
      const box = svg.getBoundingClientRect();
      const texts = [...svg.querySelectorAll("text")].map(read).filter((x) => x.b.width > 0 && x.b.height > 0);
      const smallest = texts.reduce((a, x) => (x.px < a.px ? x : a), { px: Infinity, label: "" });
      const flat = texts.filter((x) => x.flat);
      const overlap = [];
      flat.forEach((a, i) => flat.slice(i + 1).forEach((c) => crosses(a.b, c.b) && overlap.push(`${a.label}/${c.label}`)));
      return {
        width: Math.round(box.width),
        min: Math.round(smallest.px * 10) / 10,
        who: smallest.label,
        cut: texts.filter((x) => outside(x.b, box)).map((x) => x.label),
        overlap,
      };
    };
    return [...document.querySelectorAll("svg.recharts-surface")]
      .filter((svg) => {
        const box = svg.getBoundingClientRect();
        return box.width >= 100 && box.height >= 60;
      })
      .map(summarize);
  });

const check = async (page, label) => {
  const floor = floorPx(page.viewportSize().width);
  await expect(page.locator("svg.recharts-surface text").first()).toBeVisible({ timeout: 30000 });
  await page.waitForTimeout(1200);
  const charts = await measure(page);
  expect(charts.length, `${label}: 図が見える`).toBeGreaterThan(0);
  for (const c of charts) {
    expect(c.min, `${label}（箱 ${c.width}px）の最小の字 ${c.who}`).toBeGreaterThanOrEqual(floor - 0.05);
    expect(c.cut, `${label}（箱 ${c.width}px）: 箱の外へはみ出す字`).toEqual([]);
    expect(c.overlap, `${label}（箱 ${c.width}px）: 字の重なり`).toEqual([]);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${label}: 横あふれ`).toBeLessThanOrEqual(1);
};

test.describe("レイアウト: 分析系の recharts の字（画面の上の大きさ）", () => {
  for (const tab of ["technique", "losing", "techprofile"]) {
    test(`/winning-technique?tab=${tab}`, async ({ page }) => {
      await page.goto(`/winning-technique?tab=${tab}`, { waitUntil: "domcontentloaded" });
      await check(page, tab);
    });
  }

});
