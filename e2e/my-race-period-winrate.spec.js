// /my のレースボードの部品「期別の勝率」（R2、docs/design/my-dashboard/race-board.md §3）。録画の日（2026-12-05、時計 18:15 JST）の住之江 12R。
// 6艇の期ごとの全国勝率の線（指標の切り替えは出さない）・凡例の艇番・押した期の値・出走表が取れない時の InlineFetchError を見る。
// 出走表（race_entries の艇番と登録番号）と期別成績（racer_period_stats）は録画に無い組み合わせの問い合わせなので、6人分を作って差し替える
import { test, expect } from "./fixtures.js";

const RACER_IDS = [2538, 3747, 3857, 4466, 4832, 4982];
// 期ごとの行。艇番ごとに勝率を少しずつ変える（線が6本に分かれる）
const PERIOD_ROWS = RACER_IDS.flatMap((racer_id, i) =>
  [2023, 2024, 2025, 2026, 2027].flatMap((period_year, y) =>
    [1, 2].map((period_no) => ({
      racer_id, period_year, period_no, calc_from: `${period_year}-0${period_no === 1 ? 5 : 11}-01`, calc_to: "x",
      win_rate: 4 + i * 0.4 + y * 0.1 + period_no * 0.05, top2_rate: 30 + i * 3, avg_st: 0.16, starts: 100, finals: 2, wins: 3, grade: i < 3 ? "A1" : "B1",
    })),
  ),
);
const RACE = "2026-12-05-12-12";

async function open(page, { fail = false } = {}) {
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.route(/\/rest\/v1\/racer_period_stats\?select=racer_id/, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(PERIOD_ROWS) }),
  );
  await page.route(/\/rest\/v1\/race_entries\?select=boat_number%2Cracer_id/, (route) =>
    fail
      ? route.fulfill({ status: 500, contentType: "application/json", body: "{}" })
      : route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(RACER_IDS.map((racer_id, i) => ({ boat_number: i + 1, racer_id }))),
        }),
  );
  await page.goto(`/my?race=${RACE}`, { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("my-race-board")).toBeVisible({ timeout: 20000 });
}

const part = (page) => page.locator(".my-part", { hasText: "期別の勝率" });

test("6艇の線と右端の凡例を出し、指標の切り替えは出さない。押した期の値を図の下に出す", async ({ page }) => {
  await open(page);
  const chart = part(page).locator(".rcpl-svg");
  await expect(chart).toBeVisible({ timeout: 20000 });
  await expect(part(page).locator(".rcpl-chip")).toHaveCount(0);
  await expect(part(page).locator(".rcpl-title")).toContainText("全国勝率");
  expect(await chart.locator("polyline").count()).toBeGreaterThan(0);
  const box = await chart.boundingBox();
  await chart.click({ position: { x: box.width * 0.4, y: 60 } });
  await expect(part(page).locator(".tl-pick-line")).toHaveCount(1);
  // 6艇分の線。横軸の期の札は5つで、レースの日（2026-12-05）より後に終わる期（2027年前期）は混ぜない
  await expect(chart.locator("[data-grade-boat]")).toHaveCount(6);
  await expect(chart.locator("[data-period]")).toHaveCount(5);
  await expect(chart.locator("[data-period]").last()).not.toContainText("27");
});

test("出走表が取れない時は取得の失敗を出し、データなしにしない", async ({ page }) => {
  await open(page, { fail: true });
  await expect(part(page).getByRole("alert")).toBeVisible({ timeout: 20000 });
  await expect(part(page).locator(".rcpl-svg")).toHaveCount(0);
});
