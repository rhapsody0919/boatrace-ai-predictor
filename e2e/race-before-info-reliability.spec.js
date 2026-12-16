// 直前情報の表の「展示と本番の合い方」3行（オーナー 2026-12-16）。展示が上位・下位の走の3着以内と、展示STと本番STの差を6艇で並べる。
// 録画に無い問い合わせ（選手ごとの90日の走）は、試験の中で作った走で答える（本番へは出ない）。
import { test, expect } from "./fixtures.js";

const RACE = "/race/2026-09-29-16-12";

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
    if (table === "exhibition_data")
      return json(route, races.flatMap((r) => [1, 2, 3, 4, 5, 6].map((b) => ({ race_id: r, boat_number: b, exhibition_time: exTime(r, b), start_timing: 0.1, start_flag: null }))));
    if (table === "race_results")
      return json(route, races.map((r) => ({ race_id: r, ...Object.fromEntries(finishOrder(r).map((boat, i) => [`rank${i + 1}`, boat])) })));
    return json(route, races.flatMap((r) => [1, 2, 3, 4, 5, 6].map((b) => ({ race_id: r, boat_number: b, start_timing: 0.12, entry_course: b, finish_mark: null, is_flying: false, is_late_start: false }))));
  });
}

for (const width of [375, 1440]) {
  test(`展示と本番の合い方の3行を6艇で出す ${width}px`, async ({ page }) => {
    await mockRuns(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto(RACE);
    await page.locator('.race-tabs-btn[data-tab-id="beforeInfo"]').click();
    const table = page.locator(".drt-table").first();
    await expect(table.locator("tbody tr")).toHaveCount(18, { timeout: 30000 });
    const rowOf = (label) => table.locator("tbody tr").filter({ has: page.locator(".drt-label-cell", { hasText: label }) }).first();

    // 上位の走は率と◯/◯走（母数が足りる）、見出しは1行、金枠は付かない
    const upper = rowOf("展示1〜2位→3着内");
    await expect(upper).toContainText("走");
    await expect(upper.locator(".drt-best")).toHaveCount(0);
    await expect(rowOf("展示5〜6位→3着内")).toBeVisible();
    // ST の行は符号つきの平均と向き（本番が遅め／早め）
    await expect(rowOf("本番ST−展示ST")).toContainText(/本番が(遅め|早め)|差なし/);
    // 入口: 上位の行の見出しは推移の図へのリンク
    await expect(upper.locator("a.drt-label-link")).toHaveAttribute("href", /tab=extrend/);
  });
}

test("展示と本番の合い方の取得に失敗したら「取得できません」と書く", async ({ page }) => {
  await page.route(/\/rest\/v1\/race_entries\?.*racer_id=in\./, (route) => route.fulfill({ status: 500, contentType: "application/json", body: "{}" }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(RACE);
  await page.locator('.race-tabs-btn[data-tab-id="beforeInfo"]').click();
  await expect(page.locator(".drt-table").first()).toContainText("取得できません", { timeout: 30000 });
});
