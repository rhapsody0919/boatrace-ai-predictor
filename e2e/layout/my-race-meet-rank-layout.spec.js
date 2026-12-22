// /my のレースボード「今節の順位表」（C4）の行。375px で名前の列が80pxしか無く、名前・級・「予選の着順」が折れて1行117pxになっていた（本番の実測）。
// 狭い幅（1199px 以下）で、名前の列が 110px 以上（直す前 80px・直した後 128px。列の幅は見出しの「?」の置き方で決まり、データに依らない）で、全6行が 100px 以下。
// 行の高さは架空のデータ（級の札が無く着順も6走）では直す前から低いので、名前の列の幅を主に見る。録画の日（2026-12-05）の住之江 12R。今節の取得は架空の3日分で差し替える（my-race-pc-layout.spec.js と同じ作り）
import { test, expect } from "../fixtures.js";

const KEY = "boatai-user:layout:myRace";
const RACERS = [3898, 3514, 4214, 5091, 5221, 4161];
const DAYS = ["2026-12-02", "2026-12-03", "2026-12-04"];
const PRELIM_IDS = DAYS.flatMap((d) => ["01", "02"].map((r) => `${d}-12-${r}`));
const FINAL_ID = "2026-12-05-12-12";
const ALL_IDS = [...PRELIM_IDS, FINAL_ID];
const rotate = (k) => [1, 2, 3, 4, 5, 6].map((_, i) => ((i + k) % 6) + 1);

async function stubMeet(page) {
  const entries = ALL_IDS.flatMap((id) => RACERS.map((racer_id, i) => ({ race_id: id, boat_number: i + 1, racer_id, player_name: ["大澤風葵", "藤原碧生", "井上慧人", "樅山拓馬", "成貞琳平", "佐野優都"][i], motor_number: 10 + i })));
  const conditions = ALL_IDS.map((race_id) => ({
    race_id, race_stage: race_id === FINAL_ID ? "優勝戦" : "予選", is_final_day: race_id === FINAL_ID,
    series_day: DAYS.indexOf(race_id.slice(0, 10)) + 1 || 4, race_title: "架空の節",
  }));
  const results = PRELIM_IDS.map((race_id, k) => {
    const o = rotate(k);
    return { race_id, rank1: o[0], rank2: o[1], rank3: o[2], rank4: o[3], rank5: o[4], rank6: o[5] };
  });
  // 前検（時間・順位・級）。本番の行は「6.87（38位）」と級の札が付き、数字の列を広げて名前の列を狭めていた
  const pretest = RACERS.map((racer_id, i) => ({ racer_id, race_date: DAYS[0], motor_number: 10 + i, pretest_time: 6.7 + i / 100, pretest_rank: 30 + i, racer_class: i < 2 ? "A1" : "B1" }));
  await page.route("**/rest/v1/motor_pretest_stats?*", (route) => route.fulfill({ json: pretest }));
  await page.route("**/rest/v1/race_entries*", (route) =>
    route.request().url().includes("race_id=gte.2026-11-26") ? route.fulfill({ json: entries }) : route.fallback());
  await page.route("**/rest/v1/race_conditions*", (route) =>
    route.request().url().includes("race_id=gte.2026-11-26") ? route.fulfill({ json: conditions }) : route.fallback());
  await page.route("**/rest/v1/race_results*", (route) => route.fulfill({ json: results }));
  for (const table of ["races", "exhibition_data", "race_start_timings", "racer_series_points"]) {
    await page.route(`**/rest/v1/${table}?*`, (route) => route.fulfill({ json: [] }));
  }
}

test("/my の今節の順位表: 狭い幅で行が縦に長くならない（全6行が100px以下）", async ({ page }) => {
  test.skip(page.viewportSize().width >= 1200, "狭い幅の決まり（PC は変えていない）");
  await stubMeet(page);
  await page.addInitScript(([key]) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem(key, JSON.stringify({ version: 1, scene: "myRace", items: [{ card: "myRace.meet.rank" }] }));
  }, [KEY]);
  await page.goto(`/my?race=${FINAL_ID}`, { waitUntil: "domcontentloaded" });
  const rows = page.getByTestId("my-race-meet-rank").locator("tbody tr");
  await expect(rows).toHaveCount(6, { timeout: 30000 });
  const nameCol = await rows.first().locator("th").evaluate((el) => el.getBoundingClientRect().width);
  console.log(`rank name column ${page.viewportSize().width}px: ${Math.round(nameCol)}`);
  expect(nameCol, "名前の列の幅").toBeGreaterThanOrEqual(110);
  const heights = await rows.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height)));
  console.log(`rank rows ${page.viewportSize().width}px:`, heights.join(","));
  for (const h of heights) expect(h, `行の高さ ${heights.join(",")}`).toBeLessThanOrEqual(100);
});
