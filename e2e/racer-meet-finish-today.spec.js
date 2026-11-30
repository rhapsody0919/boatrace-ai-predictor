// 選手ページの「今節の着順」の線に、今日の結果の出た走が入り、横軸の下に走ごとの R と日が出る（P-05 の続き、
// ファン評価の P2「横軸に日・R が無い」「今日の済んだ走が線に無い」、2026-11-30）。今日の取得の差し替えは racer-meet-finish-line.spec.js と同じ
import { test, expect, e2eTodayJST } from "./fixtures.js";
import { stubRacerRuns } from "./racer-runs-fixture.js";
import { meetFinishRuns, meetFinishes, withTodayFinishes } from "../src/pure/racerTodayContext.js";

const TODAY_QUERY = /\/rest\/v1\/race_entries\?.*race_id=like\./;
const daysAgo = (today, n) => new Date(Date.parse(`${today}T00:00:00Z`) - n * 86400000).toISOString().slice(0, 10);

async function openRacer(page, history) {
  const today = e2eTodayJST();
  const DONE = `${today}-12-03`;
  const NEXT = `${today}-12-09`;
  // 今日の走（racer-today-runs.spec.js と同じ差し替え。3R は済み、9R はこれから）
  await page.route(TODAY_QUERY, (route) =>
    route.fulfill({ json: [{ race_id: DONE, boat_number: 2 }, { race_id: NEXT, boat_number: 4 }] }),
  );
  const rows = {
    races: [{ race_id: DONE, start_time: "11:05:00" }, { race_id: NEXT, start_time: "16:42:00" }],
    race_results: [{ race_id: DONE, rank1: 1, rank2: 2, rank3: 3, rank4: 4, race_status: "normal", refund_boats: [] }],
    race_conditions: [{ race_id: DONE, series_day: 4 }, { race_id: NEXT, series_day: 4 }],
  };
  for (const [table, json] of Object.entries(rows)) {
    await page.route(`**/rest/v1/${table}?*`, (route) =>
      route.request().url().includes(DONE) ? route.fulfill({ json }) : route.fallback(),
    );
  }
  await page.route("**/rest/v1/racer_period_stats?*", (route) => route.fulfill({ json: [] }));
  // 選手の走（racer-today-runs.spec.js の stubRaceHistory と同じ。古い表の読みと facts の RPC の両方に答える）
  const runs = history(today);
  const hit = (url) => runs.some((r) => url.includes(r.id));
  await page.route("**/rest/v1/race_entries?*", (route) => {
    const url = route.request().url();
    if (url.includes("select=race_id%2Cboat_number") && !url.includes("like.")) {
      return route.fulfill({ json: runs.map((r) => ({ race_id: r.id, boat_number: 4 })) });
    }
    return route.fallback();
  });
  const tables = {
    races: (r) => ({ race_id: r.id, venue_code: 12, race_grade: "一般" }),
    race_results: (r) => ({
      race_id: r.id, ...Object.fromEntries(r.order.map((b, i) => [`rank${i + 1}`, b])),
      winning_technique: "逃げ", payout_win: 200, payout_place_1: 110, payout_place_2: 150, race_status: null,
      ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((b) => [`actual_course_${b}`, b])),
    }),
    exhibition_data: (r) => ({ race_id: r.id, boat_number: 4, exhibition_time: 6.8 }),
    race_conditions: (r) => ({ race_id: r.id, race_stage: null, race_title: "一般", weather: "晴", wind_speed: 1, wave_height: 1 }),
    race_start_timings: (r) => ({ race_id: r.id, boat_number: 4, start_timing: 0.15, is_flying: r.mark === "F", finish_mark: r.mark ?? null, entry_course: 4 }),
  };
  for (const [table, row] of Object.entries(tables)) {
    await page.route(`**/rest/v1/${table}?*`, (route) =>
      hit(route.request().url()) ? route.fulfill({ json: runs.map(row) }) : route.fallback(),
    );
  }
  await stubRacerRuns(
    page,
    runs.map((r) => ({
      raceId: r.id, boat: 4, order: r.order, raceGrade: "一般", raceTitle: "一般", weather: "晴", windSpeed: 1,
      waveHeight: 1, technique: "逃げ", payoutWin: 200, payoutPlace1: 110, payoutPlace2: 150, exhibitionTime: 6.8,
      startTiming: 0.15, course: 4, finishMark: r.mark ?? null, isFlying: r.mark === "F",
    })),
  );
  // 選手ページは読み込みの終わり（load）が遅い外部の取得を待つので、DOM ができた時点で進む
  await page.goto("/racer/3941", { waitUntil: "domcontentloaded" });
}

test.describe.configure({ timeout: 180_000 });
test.use({ viewport: { width: 375, height: 812 } });

test("前の日までの走に今日の結果の出た走を足す。不成立・結果の読めない走は置かず、返還は記号", () => {
  const venueRuns = [
    { date: "2026-11-30", raceNo: 3, finishRank: 1, finishMark: null },
    { date: "2026-11-29", raceNo: 8, finishRank: null, finishMark: "F" },
    { date: "2026-11-28", raceNo: 4, finishRank: 2, finishMark: null },
    { date: "2026-11-20", raceNo: 1, finishRank: 6, finishMark: null },
  ];
  const prior = meetFinishRuns(venueRuns, "2026-11-30");
  expect(prior).toEqual([
    { date: "2026-11-28", raceNo: 4, finish: "2" },
    { date: "2026-11-29", raceNo: 8, finish: "F" },
  ]);
  // 今日の出走のカードの文字は今までどおり前の日まで
  expect(meetFinishes(venueRuns, "2026-11-30")).toEqual(["2", "F"]);
  const today = [
    { raceId: "2026-11-30-12-03", raceNo: 3, finish: "1着" },
    { raceId: "2026-11-30-12-05", raceNo: 5, finish: "返還" },
    { raceId: "2026-11-30-12-07", raceNo: 7, finish: "不成立" },
    { raceId: "2026-11-30-12-09", raceNo: 9, finish: null },
  ];
  expect(withTodayFinishes(prior, today).map((r) => `${r.raceNo}R:${r.finish}`)).toEqual(["4R:2", "8R:F", "3R:1", "5R:返"]);
  // 初日（前の日の走が無い）でも今日の済んだ走だけで出す。走が1つも無ければ null（段を出さない）
  expect(withTodayFinishes(null, today.slice(0, 1))).toEqual([{ date: "2026-11-30", raceNo: 3, finish: "1" }]);
  expect(withTodayFinishes(null, today.slice(3))).toBeNull();
});

test("横軸の下に走ごとの R を点の真下に、日を同じ日の走の真ん中に書く", async ({ page }) => {
  await openRacer(page, (today) => [
    { id: `${daysAgo(today, 2)}-12-04`, order: [1, 2, 4, 3, 5, 6] },
    { id: `${daysAgo(today, 1)}-12-06`, order: [4, 1, 2, 3, 5, 6] },
    { id: `${daysAgo(today, 1)}-12-11`, order: [2, 4, 1, 3, 5, 6] },
  ]);
  const today = e2eTodayJST();
  const chart = page.getByTestId("racer-meet-finish-line");
  await expect(chart.locator("circle")).toHaveCount(4);
  const axis = chart.getByTestId("racer-meet-finish-axis");
  await expect(axis.locator('[data-axis="race"]')).toHaveText(["4R", "6R", "11R", "3R"]);
  const dayLabel = (d) => `${Number(d.slice(8, 10))}日`;
  await expect(axis.locator('[data-axis="day"]')).toHaveText([dayLabel(daysAgo(today, 2)), dayLabel(daysAgo(today, 1)), dayLabel(today)]);
  const xs = (loc) => loc.evaluateAll((els) => els.map((e) => Number(e.getAttribute("x") ?? e.getAttribute("cx"))));
  const pointX = await xs(chart.locator("circle"));
  // R は点の真下
  expect(await xs(axis.locator('[data-axis="race"]'))).toEqual(pointX);
  // 2日目の札は、その日の2走（6R・11R）の真ん中
  const dayX = await xs(axis.locator('[data-axis="day"]'));
  expect(dayX[1]).toBeCloseTo((pointX[1] + pointX[2]) / 2, 5);
  await expect(page.getByTestId("racer-meet-finishes")).toContainText("下の段はレース番号と日");
});
