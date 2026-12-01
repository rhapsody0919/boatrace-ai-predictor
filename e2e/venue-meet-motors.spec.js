import { test, expect } from "./fixtures.js";

/**
 * 会場ページの「今節のモーター」（BOA-1744）。取得は録画に無いので、ここで作り物の応答を返す（本番へ素通しさせない）。
 * 12機（11〜22号機）が 2026-08-01〜05 の60レースに30走ずつ出て、着は号機の小さい順に付く（11号機が最も強い）。
 * 今節は 2026-09-25 から、今日（09-28）は1R・2R に12機が出る。率の数え方は verify-venue-meet-motors が見る
 */
const DATE = "2026-09-28";
const VENUE = 13;
const rid = (d, r) => `${d}-${VENUE}-${String(r).padStart(2, "0")}`;
const SERIES = [
  { venue_code: VENUE, start_date: "2026-09-25", end_date: "2026-09-30", total_days: 6, class_code: "G3", kind: "g3", title: "モーター杯", grade: "G3" },
];
const motorsOf = (i) => Array.from({ length: 6 }, (_, k) => 11 + ((i + k) % 12));
const RACES = Array.from({ length: 60 }, (_, i) => ({ race_id: rid(`2026-08-0${1 + Math.floor(i / 12)}`, (i % 12) + 1), race_date: `2026-08-0${1 + Math.floor(i / 12)}`, i }));
const GEN_ENTRIES = RACES.flatMap(({ race_id, i }) => motorsOf(i).map((motor_number, k) => ({ race_id, boat_number: k + 1, motor_number })));
const RESULTS = RACES.map(({ race_id, i }) => {
  const byMotor = motorsOf(i).map((m, k) => ({ m, boat: k + 1 })).sort((a, b) => a.m - b.m);
  const row = { race_id, race_status: null };
  byMotor.forEach(({ boat }, k) => {
    row[`rank${k + 1}`] = boat;
    row[`actual_course_${boat}`] = boat;
  });
  return row;
});
const MEET_ENTRIES = Array.from({ length: 12 }, (_, k) => ({
  race_id: rid(DATE, k < 6 ? 1 : 2),
  boat_number: (k % 6) + 1,
  motor_number: 11 + k,
  racer_id: 5000 + k,
  player_name: `選手${k + 1}`,
  grade: k % 2 ? "B1" : "A1",
  motor_2rate: 30,
}));
const PRETEST = MEET_ENTRIES.map((e) => ({ racer_id: e.racer_id, motor_number: e.motor_number, motor_2rate: 30, pretest_time: 6.7 }));

const edgeData = () => ({
  generatedAt: `${DATE}T00:00:00Z`,
  updatedAt: `${DATE}T00:00:00Z`,
  races: Array.from({ length: 12 }, (_, i) => ({
    raceId: rid(DATE, i + 1), venueCode: VENUE, raceNumber: i + 1, startTime: `${10 + i}:00`, raceGrade: "G3",
    raceTitle: "モーター杯", entries: [], predictions: {}, exhibitionData: [], result: null,
  })),
});

async function routeAll(page, { series = SERIES, failResults = false } = {}) {
  const json = (route, body) => route.fulfill({ json: body });
  await page.route("**/api/predictions/**", (route) => json(route, edgeData()));
  await page.route("**/rest/v1/race_series*", (route) => json(route, series));
  await page.route("**/rest/v1/venue_motor_stats*", (route) => json(route, []));
  await page.route("**/rest/v1/venue_motor_start_dates*", (route) => json(route, [{ start_date: "2026-08-01" }]));
  await page.route("**/rest/v1/racer_profiles*", (route) => json(route, []));
  // 前検日の1行（maybeSingle は配列で受ける）と、前検日の全機
  await page.route("**/rest/v1/motor_pretest_stats*", (route) =>
    json(route, route.request().url().includes("select=race_date") ? [{ race_date: "2026-09-24" }] : PRETEST),
  );
  // 世代のレースの読みだけを返し、ページのほかの読み（今日のレース等）は録画へ回す
  await page.route("**/rest/v1/races?*", (route) =>
    route.request().url().includes("race_date=gte.")
      ? json(route, RACES.map(({ race_id, race_date }) => ({ race_id, race_date })))
      : route.fallback(),
  );
  await page.route("**/rest/v1/race_entries*", (route) =>
    json(route, route.request().url().includes("race_id=in.") ? GEN_ENTRIES : MEET_ENTRIES),
  );
  await page.route("**/rest/v1/race_results*", (route) => {
    if (!route.request().url().includes("race_id=in.")) return route.fallback();
    return failResults ? route.fulfill({ status: 500, json: { message: "e2e", code: "XX000" } }) : json(route, RESULTS);
  });
}

async function openSection(page) {
  await page.addInitScript(() => {
    try {
      window.localStorage.clear();
    } catch {
      // 保存できない環境では何もしない
    }
  });
  await page.clock.setFixedTime(new Date(`${DATE}T09:00:00+09:00`));
  await page.goto(`/venue/${VENUE}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".race-card")).toHaveCount(12, { timeout: 20000 });
}

test("節の中: 今節の12機の3つの率と今日の出番の表が出て、上位・下位に印が付く", async ({ page }) => {
  await routeAll(page);
  await openSection(page);
  const section = page.getByTestId("venue-meet-motors");
  await section.scrollIntoViewIfNeeded();
  const rows = section.getByTestId("venue-meet-motors-row");
  await expect(rows).toHaveCount(12, { timeout: 20000 });
  // 着は号機の小さい順なので、2連率の高い順の先頭は11号機。1着率で上位、22号機は下位
  await expect(rows.first().locator(".vmm-motor")).toHaveText("11");
  await expect(rows.first().locator(".vmm-rate .vmm-high").first()).toBeVisible();
  await expect(rows.last().locator(".vmm-motor")).toHaveText("22");
  await expect(rows.last().locator(".vmm-rate .vmm-low").first()).toBeVisible();
  // 級と今日の出番（1R・10:00）と走数
  await expect(rows.first()).toContainText("A1");
  await expect(rows.first()).toContainText("1R 10:00");
  await expect(rows.first()).toContainText("30走");
  // 出番の R はそのレースへのリンク（見えている方の1つ）
  await expect(rows.first().locator(".vmm-slot a:visible").first()).toHaveAttribute("href", `/race/${rid(DATE, 1)}`);
  await expect(section).toContainText("入れ替え後（2026/8/1）から前節までの通算");
  await expect(section).toContainText("今日の結果を保証するものではありません");
  await expect(section.getByTestId("venue-meet-motors-line")).toContainText("全機の2連率の順位");
});

test("節の外: 表は出さず、全機の2連率の順位へのリンクの1行だけ", async ({ page }) => {
  await routeAll(page, { series: [] });
  await openSection(page);
  const line = page.getByTestId("venue-meet-motors-line");
  await line.scrollIntoViewIfNeeded();
  await expect(line).toContainText("全機の2連率の順位", { timeout: 20000 });
  await expect(page.getByTestId("venue-meet-motors")).toHaveCount(0);
});

test("取得に失敗したら、データなしにせず失敗と出す", async ({ page }) => {
  await routeAll(page, { failResults: true });
  await openSection(page);
  const section = page.getByTestId("venue-meet-motors");
  await section.scrollIntoViewIfNeeded();
  await expect(section).toContainText("今節のモーターを読み込めませんでした", { timeout: 20000 });
  await expect(section.getByTestId("venue-meet-motors-row")).toHaveCount(0);
});
