// 直前情報の表は、折ってよい所を塊で決める（オーナー 2026-12-31: iPhone で行見出しが1号艇の値に重なり、括弧の中で折れ、6号艇が画面の外へ出た）。
// 崩れは WebKit で起きた（keep-all で「→」の前後を折らない）。CI は Chromium なので、エンジンに依らない塊の形を見る
import { test, expect } from "../fixtures.js";

const RACE = "/race/2026-09-29-16-12";
// 320〜430px はスマホの幅（iPhone は 375〜430px）
const WIDTHS = [320, 360, 375, 393, 402, 430];

// 40レースを6選手が全員で走った形（1000行の上限を超えない大きさ）。日が偶数のレースは1・2号艇の展示が上位で着順も1・2着、奇数のレースは逆（1・2号艇が展示下位で着順も下位）。
// 3・4号艇の選手は上位・下位の走が無く「—」になる。ST は本番が展示より0.02遅め
const RACES = Array.from({ length: 40 }, (_, i) => `2026-08-${String(1 + (i % 20)).padStart(2, "0")}-01-${String(1 + Math.floor(i / 20)).padStart(2, "0")}`);
const isUpperRace = (r) => Number(r.slice(8, 10)) % 2 === 0;
const inList = (url, name) => {
  const m = new URL(url).searchParams.get(name);
  return m ? m.replace(/^in\.\(|\)$/g, "").split(",").map((v) => v.replace(/"/g, "")) : [];
};
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
const json = (route, body) => route.fulfill({ status: 200, contentType: "application/json", headers: CORS, body: JSON.stringify(body) });
// 上位の日は艇番が小さいほど速い・先着、下位の日は逆
const exTime = (r, b) => 6.7 + 0.05 * (isUpperRace(r) ? b : 7 - b);
const finishOrder = (r) => (isUpperRace(r) ? [1, 2, 3, 4, 5, 6] : [6, 5, 4, 3, 2, 1]);

async function mockRuns(page) {
  await page.route(/\/rest\/v1\/(race_entries|exhibition_data|race_results|race_start_timings)\?/, async (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    const url = route.request().url();
    const table = url.match(/\/rest\/v1\/([a-z_]+)\?/)[1];
    if (table === "race_entries" && url.includes("racer_id=in.")) {
      const ids = inList(url, "racer_id");
      return json(route, ids.flatMap((id, idx) => RACES.map((r) => ({ race_id: r, boat_number: idx + 1, racer_id: Number(id) }))));
    }
    if (!url.includes("race_id=in.")) return route.fallback();
    const races = inList(url, "race_id").filter((r) => RACES.includes(r));
    // このレース自身の展示の問い合わせは録画で答える（空で返すと表の今節の行が変わる）
    if (!races.length) return route.fallback();
    if (table === "exhibition_data")
      return json(route, races.flatMap((r) => [1, 2, 3, 4, 5, 6].map((b) => ({ race_id: r, boat_number: b, exhibition_time: exTime(r, b), start_timing: 0.1, start_flag: null }))));
    if (table === "race_results")
      return json(route, races.map((r) => ({ race_id: r, ...Object.fromEntries(finishOrder(r).map((boat, i) => [`rank${i + 1}`, boat])) })));
    return json(route, races.flatMap((r) => [1, 2, 3, 4, 5, 6].map((b) => ({ race_id: r, boat_number: b, start_timing: 0.12, entry_course: b, finish_mark: null, is_flying: false, is_late_start: false }))));
  });
}

async function measure(page) {
  return page.locator(".rbi-card .drt-table").first().evaluate((table) => {
    const lines = (el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return new Set([...range.getClientRects()].filter((r) => r.width).map((r) => Math.round(r.top))).size;
    };
    const cellOver = (cell) => {
      const range = document.createRange();
      const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      const right = cell.getBoundingClientRect().right;
      let over = 0;
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        range.selectNodeContents(n);
        for (const r of range.getClientRects()) if (r.width) over = Math.max(over, r.right - right);
      }
      return over;
    };
    const labels = [...table.querySelectorAll(".drt-label-cell")];
    const parts = [...table.querySelectorAll(".rbi-part, .rbi-avg-runs")];
    const pairs = [...table.querySelectorAll(".rbi-pair")];
    const wrap = table.closest(".drt-table-wrapper");
    return {
      labelOverflow: Math.max(...labels.map(cellOver)),
      arrowOverflow: Math.max(...labels.filter((c) => c.textContent.includes("→")).map(cellOver)),
      arrowChunks: [...table.querySelectorAll(".drt-label-short .rbi-chunk")].filter((c) => c.textContent.startsWith("→")).length,
      parts: parts.length,
      brokenParts: parts.filter((e) => lines(e) !== 1).map((e) => e.textContent),
      // 名前の段と値の段は全部の組で分かれる（1行に入る艇と入らない艇で段がずれない）
      joinedPairs: pairs.filter((e) => lines(e) !== 2).map((e) => e.textContent),
      tableOverflow: wrap.scrollWidth - wrap.clientWidth,
    };
  });
}

test("行見出しは列を越えず、値は塊で折れ、6艇が横スクロール無しで入る", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "layout-mobile", "スマホの幅だけを見る");
  test.slow();
  await mockRuns(page);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 812 });
    await page.goto(RACE, { waitUntil: "domcontentloaded" });
    await page.locator('.race-tabs-btn[data-tab-id="beforeInfo"]').click({ timeout: 30000 });
    await expect(page.locator(".drt-table a.rbi-trend-link").first()).toBeVisible({ timeout: 30000 });
    await expect(page.locator(".rbi-card .rbi-pair").first()).toBeVisible({ timeout: 30000 });
    // 320・360px の列は 11px の字の幅だけで決まり、フォントの違いで数 px 出る（race-detail-before-info-layout と同じ扱い）
    if (width >= 375) {
      await expect.poll(async () => (await measure(page)).tableOverflow, { message: `${width}px: 表の横のはみ出し` }).toBeLessThanOrEqual(1);
      expect((await measure(page)).labelOverflow, `${width}px: 行見出しの字が列を越える`).toBeLessThanOrEqual(1.5);
    }
    const m = await measure(page);
    expect(m.arrowOverflow, `${width}px: 「→3着内」の行見出しが列を越える`).toBeLessThanOrEqual(1.5);
    expect(m.arrowChunks, `${width}px: 「→3着内」の塊`).toBe(2);
    expect(m.parts, `${width}px: 名前・値の塊`).toBeGreaterThan(0);
    expect(m.brokenParts, `${width}px: 塊の中で折れた`).toEqual([]);
    expect(m.joinedPairs, `${width}px: 名前と値の段がそろわない`).toEqual([]);
  }
});
