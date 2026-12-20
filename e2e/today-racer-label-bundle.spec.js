import { test, expect } from "./fixtures.js";

// /today の「外枠が絡みやすいレース」と「今日走る新人」の選手の札の束（オーナー 2026-12-19「イン屋を先に」第3段）。
// 行全体がリンクなので「+N」は出さず、全部を並べる（リンクの中にボタンを入れない）。新人だけの一覧は新人の札を出さない。
test.describe.configure({ timeout: 120_000 });

const DATE = "2026-12-10";
const NOW = new Date(`${DATE}T03:00:00Z`); // JST 12:00
const rid = (venue, no) => `${DATE}-${String(venue).padStart(2, "0")}-${String(no).padStart(2, "0")}`;
const ALERT_RACE = rid(3, 5); // 12:14、5号艇に 7001（F1・イン屋。登録期は新人1年目だが外枠の一覧では新人の札を出さない）
const ROOKIE_RACE = rid(4, 4); // 12:55、4号艇に新人 5101（F1・イン屋）
const RACES = [
  { race_id: ALERT_RACE, venue_code: 3, race_number: 5, start_time: "12:14:00", cancellation_status: null },
  { race_id: ROOKIE_RACE, venue_code: 4, race_number: 4, start_time: "12:55:00", cancellation_status: null },
];
const ENTRIES = [
  { race_id: ALERT_RACE, boat_number: 5, racer_id: 7001, player_name: "札五", grade: "A1", f_count: 1, l_count: 0 },
  { race_id: ROOKIE_RACE, boat_number: 4, racer_id: 5101, player_name: "新人5101", grade: "B2", f_count: 1, l_count: 0 },
];
const PRED = [{ race_id: ALERT_RACE, racer_ids: [1, 2, 3, 4, 7001, 6], alert5_band: 1, alert6_band: null }];
const ROOKIES = [
  {
    racer_id: 5101,
    first_run_date: "2025-10-03",
    runs_before: 188,
    monthly_top3: [{ m: "2026-12", n: 12, top3: 3 }],
    race_ids: [ROOKIE_RACE],
  },
];

async function serve(page) {
  await page.clock.setFixedTime(NOW);
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/outer_alert_predictions*", (route) => route.fulfill({ json: PRED }));
  await page.route("**/rest/v1/rookie_daily?*", (route) => route.fulfill({ json: ROOKIES }));
  await page.route("**/rest/v1/outer_alert_daily?*", (route) =>
    route.fulfill({ json: [{ race_date: "2026-12-09", rookie_monthly_avg: [{ m: "2026-12", n: 500, top3: 70 }] }] }),
  );
  await page.route("**/rest/v1/races?*", (route) => route.fulfill({ json: RACES }));
  await page.route("**/rest/v1/race_entries?*", (route) => route.fulfill({ json: ENTRIES }));
  await page.route("**/rest/v1/rpc/get_racer_front_taking_counts*", (route) =>
    route.fulfill({ json: [7001, 5101].map((racer_id) => ({ racer_id, runs: 40, taken: 20 })) }),
  );
  // 7001 は登録期が新しい（新人の1年目）。racer_profiles の形は src/pure/rookieYear.js が読む
  await page.route("**/rest/v1/racer_profiles*", (route) =>
    route.fulfill({ json: [{ racer_id: 7001, name: "札五", birth_date: "2000-01-01", registration_period: "130期" }] }),
  );
}

test("外枠の一覧の行は F・L → イン屋を全部並べ（新人の艇を除く一覧なので新人の札は出さない）、「+N」は出さない", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await serve(page);
  await page.goto("/today");
  const row = page.getByTestId("outer-alert-today").locator("li").first();
  await expect(row.locator(".rlb__chip")).toHaveCount(2, { timeout: 30000 });
  const kinds = await row.locator(".rlb__chip").evaluateAll((els) => els.map((e) => e.dataset.kind));
  expect(kinds).toEqual(["flying", "inya"]);
  await expect(row.locator(".rlb__more")).toHaveCount(0);
  await expect(row.locator("a button")).toHaveCount(0);
  await expect(row.locator(".rlb__chip").first()).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});

test("今日走る新人の行は F・L とイン屋だけで、新人の札は出さない", async ({ page }) => {
  await serve(page);
  await page.goto("/today");
  const row = page.getByTestId("outer-rookie-today").locator("li").first();
  await expect(row.locator(".rlb__chip")).toHaveCount(2, { timeout: 30000 });
  const kinds = await row.locator(".rlb__chip").evaluateAll((els) => els.map((e) => e.dataset.kind));
  expect(kinds).toEqual(["flying", "inya"]);
});

// 札の材料が届く前は一覧の行を出さない（行を先に出すと札が後から入って行が下へずれる。#5240 のファン評価 P2）。
// 材料の取得に失敗したときは札なしで行を出す
test("札の材料を待つ間（上限まで）は外枠の一覧の行を出さず、届いたら札つきで出す", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await serve(page);
  let release;
  const gate = new Promise((r) => (release = r));
  await page.route("**/rest/v1/rpc/get_racer_front_taking_counts*", async (route) => {
    await gate;
    await route.fulfill({ json: [7001, 5101].map((racer_id) => ({ racer_id, runs: 40, taken: 20 })) });
  });
  await page.goto("/today");
  const list = page.getByTestId("outer-alert-today").locator(".outer-alert__list");
  await expect(list).toHaveAttribute("aria-busy", "true", { timeout: 30000 });
  await expect(page.getByTestId("outer-alert-today").locator("li")).toHaveCount(0);
  release();
  await expect(page.getByTestId("outer-alert-today").locator("li").first().locator(".rlb__chip")).toHaveCount(2, { timeout: 30000 });
});

test("イン屋の材料の取得に失敗しても、外枠の一覧の行はイン屋の札なしで出る", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await serve(page);
  await page.route("**/rest/v1/rpc/get_racer_front_taking_counts*", (route) => route.fulfill({ status: 500, json: { message: "boom" } }));
  await page.goto("/today");
  const row = page.getByTestId("outer-alert-today").locator("li").first();
  await expect(row).toBeVisible({ timeout: 30000 });
  await expect(row.locator("[data-kind=inya]")).toHaveCount(0);
});

test("札の材料が遅いと上限（1.5秒）の後に札なしで行を出し、届いたら札を足す", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await serve(page);
  let release;
  const gate = new Promise((r) => (release = r));
  await page.route("**/rest/v1/rpc/get_racer_front_taking_counts*", async (route) => {
    await gate;
    await route.fulfill({ json: [7001, 5101].map((racer_id) => ({ racer_id, runs: 40, taken: 20 })) });
  });
  await page.goto("/today");
  const row = page.getByTestId("outer-alert-today").locator("li").first();
  await expect(row).toBeVisible({ timeout: 30000 });
  await expect(row.locator(".rlb__chip")).toHaveCount(0);
  release();
  await expect(row.locator(".rlb__chip")).toHaveCount(2, { timeout: 30000 });
});

test("イン屋の材料が失敗しても、出走表の F・L の札は出る", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await serve(page);
  await page.route("**/rest/v1/rpc/get_racer_front_taking_counts*", (route) => route.fulfill({ status: 500, json: { message: "boom" } }));
  await page.goto("/today");
  const chips = page.getByTestId("outer-alert-today").locator("li").first().locator(".rlb__chip");
  await expect(chips).toHaveCount(1, { timeout: 30000 });
  await expect(chips.first()).toHaveAttribute("data-kind", "flying");
});
