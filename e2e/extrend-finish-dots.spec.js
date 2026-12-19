// 選手別展示タイム推移の図に着順の点（3着以内＝塗り・4〜6着＝白抜き）と、展示の順位別の3着以内率の札が付く（オーナー 2026-12-16、段4）。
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
      return json(route, races.flatMap((r) => [1, 2, 3, 4, 5, 6].map((b) => ({ race_id: r, boat_number: b, exhibition_time: exTime(r, b) }))));
    if (table === "race_results")
      return json(route, races.map((r) => ({ race_id: r, ...Object.fromEntries((isUpper(r) ? [1, 2, 3, 4, 5, 6] : [6, 5, 4, 3, 2, 1]).map((boat, i) => [`rank${i + 1}`, boat])) })));
    return json(route, races.flatMap((r) => [1, 2, 3, 4, 5, 6].map((b) => ({ race_id: r, boat_number: b, start_timing: 0.12, entry_course: b, finish_mark: null, is_flying: false, is_late_start: false }))));
  });
}

for (const width of [375, 1440]) {
  test(`推移の図に着順の点と、展示の上位・下位の3着以内の札が付く ${width}px`, async ({ page }) => {
    await mockRuns(page);
    await page.setViewportSize({ width, height: 900 });
    await gotoAnalysisTabOnFixedDate(page, "extrend");
    await page.locator(".motor-ranking-row").first().click();
    const chart = page.locator(".racer-run-trend");
    await expect(chart).toBeVisible({ timeout: 30_000 });
    // 狭い幅は直近50走だけ描くので、40走は全部ある。上位20走は3着以内（塗り）、下位20走は6着（白抜き）
    await expect(chart.locator(".racer-run-finish-in")).toHaveCount(20);
    await expect(chart.locator(".racer-run-finish-out")).toHaveCount(20);
    const summary = page.locator(".racer-run-reliability");
    await expect(summary).toContainText("100%（20走中20回）");
    await expect(summary).toContainText("0%（20走中0回）");
    await expect(page.locator(".racer-run-finish-note")).toContainText("上ほど展示が速い");
  });
}
