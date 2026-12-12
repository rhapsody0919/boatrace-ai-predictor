// /my のレースボードの「今節の得点率と準優の目安」（R3b、docs/design/my-dashboard/race-board.md §3）。
// 録画の日（2026-12-05、時計 18:15 JST）の住之江 12R（優勝戦）。録画に今節の走の取得が無いので、
// 節の取得（race_entries・race_conditions と結果の束）だけを架空の3日分（予選12/02〜12/04）で差し替える。
// 6人は録画の出走表の選手。予選の後のレースなので「予選の終わりまで」を添え、図は日ごとの線になる
import { test, expect } from "./fixtures.js";

const RACERS = [3898, 3514, 4214, 5091, 5221, 4161];
const DAYS = ["2026-12-02", "2026-12-03", "2026-12-04"];
const prelimIds = DAYS.flatMap((d) => ["01", "02"].map((r) => `${d}-12-${r}`));
const FINAL_ID = "2026-12-05-12-12";
const entriesOf = (ids) => ids.flatMap((id) => RACERS.map((racer_id, i) => ({ race_id: id, boat_number: i + 1, racer_id, player_name: `選手${i + 1}`, motor_number: 10 + i })));
const rotate = (k) => [1, 2, 3, 4, 5, 6].map((_, i) => ((i + k) % 6) + 1);

async function stubMeet(page, { withMeet }) {
  const ids = withMeet ? [...prelimIds, FINAL_ID] : [];
  const conditions = ids.map((race_id) => ({
    race_id,
    race_stage: race_id === FINAL_ID ? "優勝戦" : "予選",
    is_final_day: race_id === FINAL_ID,
    series_day: DAYS.indexOf(race_id.slice(0, 10)) + 1 || 4,
    race_title: "架空の節",
  }));
  const results = prelimIds.map((race_id, k) => {
    const o = rotate(k);
    return { race_id, rank1: o[0], rank2: o[1], rank3: o[2], rank4: o[3], rank5: o[4], rank6: o[5] };
  });
  await page.route("**/rest/v1/race_entries*", (route) =>
    route.request().url().includes("race_id=gte.2026-11-26") ? route.fulfill({ json: entriesOf(ids) }) : route.fallback(),
  );
  await page.route("**/rest/v1/race_conditions*", (route) =>
    route.request().url().includes("race_id=gte.2026-11-26") ? route.fulfill({ json: conditions }) : route.fallback(),
  );
  await page.route("**/rest/v1/race_results*", (route) => route.fulfill({ json: results }));
  for (const table of ["races", "motor_pretest_stats", "exhibition_data", "race_start_timings", "racer_series_points"]) {
    await page.route(`**/rest/v1/${table}?*`, (route) => route.fulfill({ json: [] }));
  }
}

async function open(page) {
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto(`/my?race=${FINAL_ID}`, { waitUntil: "domcontentloaded" });
  const part = page.locator(".my-part", { hasText: "今節の得点率と準優の目安" });
  await expect(part).toBeVisible({ timeout: 20000 });
  return part;
}

test("今節の3日分の走があれば、6艇の得点率の線を出し、予選の後のレースには「予選の終わりまで」を添える", async ({ page }) => {
  await stubMeet(page, { withMeet: true });
  const part = await open(page);
  await expect(part.getByTestId("ta-series-trend")).toBeVisible({ timeout: 20000 });
  await expect(part.locator("[data-boat]")).toHaveCount(6);
  await expect(part.getByText("予選の終わりまでの得点率")).toBeVisible();
  await expect(part.getByText("読み込めなかった")).toHaveCount(0);
});

test("節の走が無ければ「今節の走はまだ無い」（失敗にも図にもしない）", async ({ page }) => {
  await stubMeet(page, { withMeet: false });
  const part = await open(page);
  await expect(part.getByText("今節の走はまだ無い")).toBeVisible({ timeout: 20000 });
  await expect(part.getByTestId("ta-series-trend")).toHaveCount(0);
});
