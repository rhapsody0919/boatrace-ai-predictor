// 今節の小さな図の ST の差を、ほかの差と同じ「+ / −（U+2212）/ ±0.00」で書く（M 規則1、formatSigned。オーナー 2026-12-07）。
// 以前は差 0 を「差 0.00」と符号なしで出し、0 だけ書き方が違った
import { test, expect } from "./fixtures.js";
import { answerRacerRunsFrom203 } from "./racer-scoped-stub.js";

const RACE = "/race/2026-09-28-09-11";

// 203 の1行。表示の会場（09）の 9/26・9/27 が今節、1月の別の会場が通常の走
function row(date, venue, st) {
  return {
    race_id: `${date}-${String(venue).padStart(2, "0")}-01`, boat_number: 1, grade: "A1", f_count: 0,
    race_date: date, venue_code: venue, race_grade: "一般", ranks: [1, 2, 3, 4, 5, 6], race_status: null,
    winning_technique: "逃げ", payout_win: 200, actual_courses: [1, 2, 3, 4, 5, 6], race_stage: null,
    race_title: null, wave_height: null, series_day: null, is_final_day: null,
    st_rows: [[1, st, false, false, "1", 1]], exhibition_rows: null,
  };
}

function rows(meetSt) {
  const base = ["2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08"].map((d) => row(d, 2, 0.15));
  return [...base, row("2026-09-26", 9, meetSt), row("2026-09-27", 9, meetSt)];
}

for (const [meetSt, text] of [[0.15, "差 ±0.00"], [0.17, "差 +0.02"]]) {
  test(`375px: 今節の平均 ST ${meetSt}・通常 0.15 の差は「${text}」`, async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width: 375, height: 900 });
    // 今節タブの走は RPC 203 から読む。get_racer_runs に移った後も同じ走が届くよう両方に答える
    await page.route("**/rest/v1/rpc/get_racer_scoped_race_rows*", (route) => route.fulfill({ json: rows(meetSt) }));
    await answerRacerRunsFrom203(page, () => rows(meetSt));
    await page.goto(RACE);
    await page.locator(".race-tabs-btn", { hasText: "今節" }).click();
    await expect(page.locator(".rmt-sparks .rmt-verdict")).toHaveText(text, { timeout: 30000 });
  });
}
