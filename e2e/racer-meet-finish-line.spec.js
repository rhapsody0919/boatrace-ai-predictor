// 選手ページの「今節の着順」: 今節の前の日までの着順を走ごとに並べ、線で結ぶ（P-05、オーナー 2026-11-30）。
// 上が1着・左が古い。遅れて届くので「今節」の段（#3831）の中に置く。今日の出走のカードの文字（今節の着順 3 1 2）はそのまま。
// 今日の結果の出た走（3R の2着。履歴に入った今日の走）も線の最後に入る（P-05 の続き。横軸の R と日・今日の F は racer-meet-finish-today.spec.js）
import { test, expect, e2eTodayJST } from "./fixtures.js";
import { stubRacerRuns } from "./racer-runs-fixture.js";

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

// 今日の済んだ走（履歴の今日の 3R）も線に入る（P-05 の続き）。試験名は guard-weakening が名で照らすので変えない
test("今節の着順を左が古い順に並べて線で結び、今日の出走のカードの文字はそのまま", async ({ page }) => {
  await openRacer(page, (today) => [
    { id: `${daysAgo(today, 3)}-12-04`, order: [1, 2, 4, 3, 5, 6] },
    { id: `${daysAgo(today, 2)}-12-06`, order: [4, 1, 2, 3, 5, 6] },
    { id: `${daysAgo(today, 1)}-12-03`, order: [2, 4, 1, 3, 5, 6] },
    { id: `${today}-12-03`, order: [1, 4, 2, 3, 5, 6] },
  ]);
  // カードの文字も線と同じ範囲（今日の済んだ 3R の2着まで）。2026-12-01 に線とそろえた
  await expect(page.getByTestId("racer-today-meet")).toHaveText("今節の着順3 1 2 2");
  const section = page.getByTestId("racer-meet-finishes");
  await expect(section.locator("h3")).toHaveText("今節の着順（住之江、結果の出た走まで）");
  const chart = section.getByTestId("racer-meet-finish-line");
  await expect(chart).toHaveAttribute("aria-label", "今節の着順（左が古い） 3 1 2 2");
  const circles = chart.locator("circle");
  await expect(circles).toHaveCount(4);
  // 点は左から古い順（x が増える）で、着順の段（data-rank）に置く。上ほど上の着
  const pts = await circles.evaluateAll((els) =>
    els.map((e) => ({ x: Number(e.getAttribute("cx")), y: Number(e.getAttribute("cy")), rank: e.getAttribute("data-rank") })),
  );
  expect(pts.map((p) => p.rank)).toEqual(["3", "1", "2", "2"]);
  expect(pts[0].x).toBeLessThan(pts[1].x);
  expect(pts[1].x).toBeLessThan(pts[2].x);
  expect(pts[1].y).toBeLessThan(pts[2].y);
  expect(pts[2].y).toBeLessThan(pts[0].y);
  expect(pts[2].x).toBeLessThan(pts[3].x);
  // 4つの点を1本の線で結ぶ
  const lines = chart.locator("polyline");
  await expect(lines).toHaveCount(1);
  expect((await lines.getAttribute("points")).split(" ")).toHaveLength(4);
  // 「今節」の段の中で、プロフィールより下
  const sBox = await section.boundingBox();
  const pBox = await page.locator(".racer-profile-card").first().boundingBox();
  expect(sBox.y).toBeGreaterThan(pBox.y);
});

test("着順の無い走は記号で置き、そこで線を切る", async ({ page }) => {
  await openRacer(page, (today) => [
    { id: `${daysAgo(today, 3)}-12-04`, order: [1, 2, 4, 3, 5, 6] },
    { id: `${daysAgo(today, 2)}-12-06`, order: [4, 1, 2, 3, 5, 6] },
    { id: `${daysAgo(today, 1)}-12-03`, order: [1, 2, 3, 5, 6, null], mark: "F" },
    { id: `${today}-12-03`, order: [1, 4, 2, 3, 5, 6] },
  ]);
  const chart = page.getByTestId("racer-meet-finish-line");
  // 今日の済んだ走（2着）は F の後に1点だけ（結ぶ相手が無い）
  await expect(chart.locator("circle")).toHaveCount(3);
  await expect(chart).toContainText("F");
  // F の前の2走だけを結ぶ
  await expect(chart.locator("polyline")).toHaveCount(1);
  expect((await chart.locator("polyline").getAttribute("points")).split(" ")).toHaveLength(2);
});
