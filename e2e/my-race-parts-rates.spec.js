// /my のレースボードに足した部品（期別の2連率・期別の3連率・期別の平均ST・モーター3連率）が、並びに入れると描かれる（race-board.md §3）。
// 出走表・期別成績・モーターの世代と走は、既存の spec（my-race-period-winrate・my-race-motor-top2）と同じ偽の応答で差し替える
import { test, expect } from "./fixtures.js";
import { mockGeneration, raceId as MOTOR_RACE } from "./motorGenerationMock.js";

const KEY = "boatai-user:layout:myRace";
const RACER_IDS = [2538, 3747, 3857, 4466, 4832, 4982];
const PERIOD_ROWS = RACER_IDS.flatMap((racer_id, i) =>
  [2023, 2024, 2025, 2026].flatMap((period_year, y) =>
    [1, 2].map((period_no) => ({
      racer_id, period_year, period_no, calc_from: `${period_year}-0${period_no === 1 ? 5 : 11}-01`, calc_to: "x",
      win_rate: 4 + i * 0.4 + y * 0.1, top2_rate: 30 + i * 3 + y, avg_st: 0.14 + i * 0.01 + y * 0.005, starts: 100, finals: 2, wins: 3, grade: i < 3 ? "A1" : "B1",
      first_count: 20, second_count: 20, c1_p3: 3, c2_p3: 3, c3_p3: 3, c4_p3: 3, c5_p3: 3, c6_p3: 3,
    })),
  ),
);

const seed = (page, cards) =>
  page.addInitScript(([key, list]) => {
    localStorage.setItem(key, JSON.stringify({ version: 1, scene: "myRace", items: list.map((card) => ({ card })) }));
    localStorage.setItem("boatai:cookie-consent", "rejected");
  }, [KEY, cards]);

test("期別の2連率と平均ST: 6艇の線が出て、題は指標の名", async ({ page }) => {
  await seed(page, ["myRace.period.top2Rate", "myRace.period.avgSt"]);
  await page.route(/\/rest\/v1\/racer_period_stats\?select=racer_id/, (route) => route.fulfill({ json: PERIOD_ROWS }));
  await page.route(/\/rest\/v1\/race_entries\?select=boat_number%2Cracer_id/, (route) =>
    route.fulfill({ json: RACER_IDS.map((racer_id, i) => ({ boat_number: i + 1, racer_id })) }));
  await page.goto("/my?race=2026-12-05-12-12", { waitUntil: "domcontentloaded" });
  const top2 = page.locator(".my-part", { hasText: "期別の2連率" });
  const st = page.locator(".my-part", { hasText: "期別の平均 ST" });
  await expect(top2.locator(".rcpl-svg")).toBeVisible({ timeout: 20000 });
  await expect(st.locator(".rcpl-svg")).toBeVisible({ timeout: 20000 });
  await expect(top2.locator(".rcpl-title")).toContainText("2連率");
  await expect(st.locator(".rcpl-title")).toContainText("平均ST");
  await expect(top2.locator("[data-grade-boat]")).toHaveCount(6);
  await expect(st.locator("[data-grade-boat]")).toHaveCount(6);
});

test("モーター3連率の推移: 図と3連率の「?」・6基の艇が出る", async ({ page }) => {
  await seed(page, ["myRace.motor.top3Rate"]);
  await mockGeneration(page);
  await page.route((url) => url.pathname.endsWith("/race_entries") && url.search.includes("race_id=eq."), (route) =>
    route.fulfill({ json: [1, 2, 3, 4, 5, 6].map((b) => ({ boat_number: b, player_name: `選手 ${b}`, motor_number: 10 + b })) }));
  await page.route((url) => url.pathname.endsWith("/exhibition_data") && url.search.includes("race_id=eq."), (route) => route.fulfill({ json: [] }));
  await page.goto(`/my?race=${MOTOR_RACE}`, { waitUntil: "domcontentloaded" });
  const part = page.getByTestId("my-race-motor-top3");
  await expect(part.locator(".mtc-chart")).toBeVisible({ timeout: 30000 });
  await expect(part.locator(".mtc-tag")).toHaveText(/公式/);
  await expect(part.locator(".mtc-boat")).toHaveCount(6);
  await part.locator(".trc-head button").click();
  await expect(page.locator(".term-hint__popover")).toContainText("3連率");
});

test("期別の3連率: 1・2着とコース別の3着の回数から出した値（58.0）で6艇の線が出る", async ({ page }) => {
  await seed(page, ["myRace.period.top3Rate"]);
  await page.route(/\/rest\/v1\/racer_period_stats\?select=racer_id/, (route) => route.fulfill({ json: PERIOD_ROWS }));
  await page.route(/\/rest\/v1\/race_entries\?select=boat_number%2Cracer_id/, (route) =>
    route.fulfill({ json: RACER_IDS.map((racer_id, i) => ({ boat_number: i + 1, racer_id })) }));
  await page.goto("/my?race=2026-12-05-12-12", { waitUntil: "domcontentloaded" });
  const part = page.locator(".my-part", { hasText: "期別の3連率" });
  await expect(part.locator(".rcpl-svg")).toBeVisible({ timeout: 20000 });
  await expect(part.locator(".rcpl-title")).toContainText("3連率");
  await expect(part.locator("[data-grade-boat]")).toHaveCount(6);
  await expect(part.locator(".tl-end-value").first()).toHaveText("58.0");
});
