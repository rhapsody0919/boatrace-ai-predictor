// 選手別展示タイム推移の下に、展示STと本番STの重ね（棒の図）と本番−展示の符号つき平均が出る（オーナー 2026-12-16「stも」、段5）。
// 録画に無い選手の90日の走は、試験の中で作った走で答える（本番へは出ない）。
import { test, expect } from "./fixtures.js";
import { gotoAnalysisTabOnFixedDate } from "./smoke/helpers.js";

test.describe.configure({ timeout: 120_000 });

// 40走。日が偶数の走は1号艇が展示1位で1着、奇数の走は展示6位で6着（上位は20/20、下位は0/20）
const RACES = Array.from({ length: 40 }, (_, i) => `2026-08-${String(1 + (i % 20)).padStart(2, "0")}-01-${String(1 + Math.floor(i / 20)).padStart(2, "0")}`);
const isUpper = (r) => Number(r.slice(8, 10)) % 2 === 0;
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
const json = (route, body) => route.fulfill({ status: 200, contentType: "application/json", headers: CORS, body: JSON.stringify(body) });
const inList = (url, name) => {
  const m = new URL(url).searchParams.get(name);
  return m ? m.replace(/^in\.\(|\)$/g, "").split(",").map((v) => v.replace(/"/g, "")) : [];
};
const exTime = (r, b) => 6.7 + 0.05 * (isUpper(r) ? b : 7 - b);

async function mockRuns(page) {
  await page.route(/\/rest\/v1\/(race_entries|exhibition_data|race_results|race_start_timings)\?/, async (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    const url = route.request().url();
    const table = url.match(/\/rest\/v1\/([a-z_]+)\?/)[1];
    if (table === "race_entries" && /racer_id=eq\./.test(url) && url.includes("race_id=gte.")) {
      return json(route, RACES.map((r) => ({ race_id: r, boat_number: 1 })));
    }
    if (!url.includes("race_id=in.")) return route.fallback();
    const races = inList(url, "race_id").filter((r) => RACES.includes(r));
    if (table === "exhibition_data")
      return json(route, races.flatMap((r) => [1, 2, 3, 4, 5, 6].map((b) => ({ race_id: r, boat_number: b, exhibition_time: exTime(r, b), start_timing: 0.1, start_flag: null }))));
    if (table === "race_results")
      return json(route, races.map((r) => ({ race_id: r, ...Object.fromEntries((isUpper(r) ? [1, 2, 3, 4, 5, 6] : [6, 5, 4, 3, 2, 1]).map((boat, i) => [`rank${i + 1}`, boat])) })));
    return json(route, races.flatMap((r) => [1, 2, 3, 4, 5, 6].map((b) => ({ race_id: r, boat_number: b, start_timing: 0.12, entry_course: b, finish_mark: null, is_flying: false, is_late_start: false }))));
  });
}

for (const width of [375, 1440]) {
  test(`展示STと本番STの重ねと符号つき平均が出る ${width}px`, async ({ page }) => {
    await mockRuns(page);
    await page.setViewportSize({ width, height: 900 });
    await gotoAnalysisTabOnFixedDate(page, "extrend");
    await page.locator(".motor-ranking-row").first().click();
    const st = page.locator(".racer-run-st");
    await expect(st).toBeVisible({ timeout: 30_000 });
    // 本番0.12・展示0.10 の40走 → 本番が遅め +0.02
    await expect(st).toContainText("+0.02秒（本番が遅め、40走）");
    await expect(st.locator(".strd-svg")).toBeVisible();
  });
}
