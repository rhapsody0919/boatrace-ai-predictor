// /grandprix の「公式の期ごとの成績」の重ねた線（GrandPrixPeriodOverlay）の右端の選手名は、375・1440・1920px のどれでも画面の上で 13px 以上で、名前どうしが重ならず、図の外へも横にもはみ出さない（オーナー 2026-12-17「全部推奨どおり」、取りまとめ経由）。
// 勝率が近い18人（名前が一番重なりやすい形）を固定の応答で作る。字の大きさは svg の倍率を掛けた画面の上の値で測る
import { test, expect } from "../fixtures.js";
import { EDITION, PRIZE_RANKING } from "../../src/data/grandPrixFeature.js";
import { periodsEndedBefore } from "../../src/pure/basicInfoStatsPeriodMeet.js";

const RACERS = PRIZE_RANKING.racers;

async function routeClosePeriods(page) {
  const ps = periodsEndedBefore(EDITION.startDate, 5);
  await page.route("**/rest/v1/racer_period_stats*", (route) => {
    const url = decodeURIComponent(route.request().url());
    if (url.includes("limit=1")) return route.fulfill({ json: [{ racer_id: 1 }] });
    const rows = RACERS.flatMap((r, i) =>
      ps.map((p) => ({
        racer_id: r.toban,
        period_year: p.periodYear,
        period_no: p.periodNo,
        calc_from: p.calcFrom,
        calc_to: p.calcTo,
        win_rate: Number((6.5 + (i % 4) * 0.01).toFixed(2)),
        top2_rate: 40 + (i % 4),
        avg_st: 0.15,
        starts: 90 + i,
        finals: 1,
        wins: 0,
        grade: "A1",
      })),
    );
    return route.fulfill({ json: rows });
  });
}

const measureNames = (page) =>
  page.evaluate(() => {
    const svg = document.querySelector("section[aria-labelledby=gp-trend-h] .gpo svg");
    const sb = svg.getBoundingClientRect();
    // 字の箱は、基準線から上に 0.88em・下に 0.12em の1文字ぶん（svg の text の外枠は行の高さを含み、字より縦に大きい）
    const names = [...svg.querySelectorAll(".gpo-name")].map((el) => {
      const m = el.getScreenCTM();
      const b = el.getBoundingClientRect();
      const size = parseFloat(getComputedStyle(el).fontSize) * Math.hypot(m.a, m.b);
      const base = sb.top + Number(el.getAttribute("y")) * m.d;
      return { size, left: b.left, right: b.right, top: base - size * 0.88, bottom: base + size * 0.12 };
    });
    const overlaps = [];
    names.forEach((a, i) =>
      names.slice(i + 1).forEach((b) => {
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (w > 0.5 && h > 0.5) overlaps.push([i, names.indexOf(b)]);
      }),
    );
    return {
      count: names.length,
      minSize: Math.min(...names.map((n) => n.size)),
      overlaps,
      outside: names.filter((n) => n.right > sb.right + 0.5 || n.left < sb.left).length,
      pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });

test.describe("レイアウト: /grandprix の期ごとの成績の右端の選手名", () => {
  for (const width of [375, 1440, 1920]) {
    test(`${width}px: 名前は 13px 以上で重ならず、図の外にも横にもはみ出さない`, async ({ page }) => {
      test.setTimeout(120000);
      await page.setViewportSize({ width, height: 900 });
      await routeClosePeriods(page);
      await page.goto("/grandprix", { waitUntil: "domcontentloaded" });
      const sec = page.locator("section[aria-labelledby=gp-trend-h]");
      await expect(sec.locator(".gpo-name")).toHaveCount(RACERS.length, { timeout: 60000 });
      const m = await measureNames(page);
      expect(m.minSize, "名前の字（画面の上の px）").toBeGreaterThanOrEqual(12.95);
      expect(m.overlaps, "重なる名前の組").toEqual([]);
      expect(m.outside, "図の外へはみ出す名前").toBe(0);
      expect(m.pageOverflow, "ページの横はみ出し").toBeLessThanOrEqual(1);
    });
  }
});
