// /my のレースボードの「今節の ST の推移」（R3c、docs/design/my-dashboard/race-board.md §3）。
// 録画の日（2026-12-05、時計 18:15 JST）の住之江 12R（優勝戦）。録画に今節の走の取得が無いので、節の取得を架空の3日分（予選12/02〜12/04）に差し替える。
// 6人は録画の出走表の選手。今節タブと同じ6艇の推移の図（TrendChart）が出て、走が無ければ「今節の走はまだ無い」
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
  // 12/03 1R の3号艇はフライング（値は無く、着順は F）
  const starts = prelimIds.flatMap((race_id, k) =>
    RACERS.map((_, i) => {
      const flying = k === 2 && i === 2;
      return { race_id, boat_number: i + 1, start_timing: flying ? null : 0.1 + ((i * 2 + k * 5) % 11) / 100, is_flying: flying, finish_mark: flying ? "F" : null };
    }),
  );
  await page.route("**/rest/v1/race_entries*", (route) =>
    route.request().url().includes("race_id=gte.2026-11-26") ? route.fulfill({ json: entriesOf(ids) }) : route.fallback(),
  );
  await page.route("**/rest/v1/race_conditions*", (route) =>
    route.request().url().includes("race_id=gte.2026-11-26") ? route.fulfill({ json: conditions }) : route.fallback(),
  );
  await page.route("**/rest/v1/race_results*", (route) => route.fulfill({ json: results }));
  await page.route("**/rest/v1/race_start_timings?*", (route) => route.fulfill({ json: withMeet ? starts : [] }));
  for (const table of ["races", "motor_pretest_stats", "exhibition_data", "racer_series_points"]) {
    await page.route(`**/rest/v1/${table}?*`, (route) => route.fulfill({ json: [] }));
  }
}

async function open(page) {
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:myRace", JSON.stringify({ version: 1, scene: "myRace", items: [{ card: "myRace.meet.st" }] }));
  });
  await page.goto(`/my?race=${FINAL_ID}`, { waitUntil: "domcontentloaded" });
  const part = page.locator(".my-part", { hasText: "今節の ST の推移" });
  await expect(part).toBeVisible({ timeout: 20000 });
  return part;
}

test("今節に走があれば、6艇の ST の推移の図（今節タブと同じ TrendChart）を出す", async ({ page }) => {
  await stubMeet(page, { withMeet: true });
  const part = await open(page);
  await expect(part.locator("svg").first()).toBeVisible({ timeout: 20000 });
  await expect(part.locator("[data-boat]")).toHaveCount(6);
  await expect(part.getByText("読み込めなかった")).toHaveCount(0);
  await expect(part.getByText("6艇の今節の1走ごとの ST")).toBeVisible();
  // 艇を選んでいない図は6本とも薄くしない（今節タブの「選んだ艇以外を薄く」を /my に持ち込まない）
  const opacities = await part.locator("[data-boat]").evaluateAll((els) => els.map((el) => getComputedStyle(el).opacity));
  expect(opacities.every((o) => Number(o) === 1)).toBe(true);
  // 節の途中のフライングは、選んでいない図でも薄い点でなく艇番つきの「3F」の札で出す（ST を控える材料を見落とさせない）
  await expect(part.locator(".trc-flag-tag")).toHaveCount(1);
  await expect(part.locator(".trc-flag text")).toHaveText("3F");
});

test("節の走が無ければ「今節の走はまだ無い」（失敗にも図にもしない）", async ({ page }) => {
  await stubMeet(page, { withMeet: false });
  const part = await open(page);
  await expect(part.getByText("今節の走はまだ無い")).toBeVisible({ timeout: 20000 });
  await expect(part.locator("svg")).toHaveCount(0);
});
