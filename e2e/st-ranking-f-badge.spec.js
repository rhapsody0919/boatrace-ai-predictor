import { test, expect, e2eTodayJST } from "./fixtures.js";

// スタートの速さランキングの F の印（racer_st_ranking.f_count・f_count_date）。
// F1・F2 は印が出て、F0・値なし・前の期の値は出ない。取れていない人数は注記に出る。日付は録画の時刻からの相対
const dayShift = (days) => new Date(Date.parse(`${e2eTodayJST()}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
const row = (id, top, extra = {}) => ({
  racer_id: id, racer_class: "A1", window_runs: 90, ranked_runs: 90, top_count: top, rank_sum: 250,
  st_sum: 10.8, st_sumsq: 1.4, rel_sum: 4.0, rel_sumsq: 0.4, rel_runs: 90, course1_runs: 18,
  window_start: dayShift(-150), window_end: dayShift(-1), window_size: 90, rule_version: 1, ...extra,
});

test("F1・F2 の印が出て、F0・値なし・前の期の値には出ず、取れていない人数が注記に出る", async ({ page }) => {
  const today = e2eTodayJST();
  const rows = [
    row(7001, 80, { f_count: 1, f_count_date: today }),
    row(7002, 79, { f_count: 2, f_count_date: today }),
    row(7003, 78, { f_count: 0, f_count_date: today }),
    row(7004, 77, { f_count: null, f_count_date: null }),
    row(7005, 76, { f_count: 1, f_count_date: "2025-01-10" }), // 今期でない日の値
  ];
  const racers = rows.map((r) => ({ racer_id: r.racer_id, name: `試験 選手${r.racer_id}`, branch: "東京", birth_date: "1990-01-01", registration_period: "100期", hometown: "東京都", height_cm: 170, weight_kg: 52 }));
  await page.route("**/rest/v1/racer_st_ranking?*", (route) => route.fulfill({ json: rows }));
  await page.route("**/rest/v1/racer_profiles?*", (route) => route.fulfill({ json: racers }));
  await page.goto("/racers/st-ranking");
  const list = page.locator(".st-rank__row");
  await expect(list).toHaveCount(5);
  await expect(list.nth(0).locator(".flying-badge")).toHaveText("F1");
  await expect(list.nth(1).locator(".flying-badge")).toHaveText("F2");
  await expect(list.nth(1).locator(".flying-badge")).toHaveClass(/is-f2/);
  for (const i of [2, 3, 4]) await expect(list.nth(i).locator(".flying-badge")).toHaveCount(0);
  await expect(page.getByText("取れていない2人は")).toBeVisible();
});
