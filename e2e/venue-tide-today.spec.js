import { test, expect } from "./fixtures.js";

/**
 * 「潮と成績」の「今日の潮」の1行（本日の会場ページだけ）。
 *
 * - 潮位表の行（tide_station_daily）と締切の時刻から、締切の最初〜最後に入る満潮・干潮と、上げ潮・下げ潮の時間帯を時刻の順に出す
 *   （上げ潮だけにすると狙い目の推奨に読めるので両方。全部下げ潮の日も出す）
 * - 取得の失敗は取得の失敗の部品（「データなし」にしない）。再読み込みで出る
 * - 行が無い（Cron の取り込みの前）は1行を出さず、表は出す
 * - 過去の日のページでは出さない（文言が「今日」）
 *
 * tide_station_daily は録画に無いので route で差し替える。レースの並びは Edge API を差し替えて固定する
 * （1R 10:30 〜 12R 16:00、venue-tide-section.spec.js と同じ形）。
 */

const DATE = "2026-09-28";
const HOURLY = [100, 90, 80, 70, 60, 55, 60, 70, 80, 90, 100, 120, 140, 150, 145, 130, 110, 90, 70, 60, 58, 65, 80, 95];
const ROW = (tide_date) => ({
  tide_date,
  hourly_cm: HOURLY,
  high_times: ["00:00:00", "13:12:00"],
  high_cm: [100, 151],
  low_times: ["05:18:00", "20:15:00"],
  low_cm: [54, 57],
});

const edgeData = (venue) => ({
  generatedAt: `${DATE}T00:00:00Z`,
  updatedAt: `${DATE}T00:00:00Z`,
  races: Array.from({ length: 12 }, (_, i) => i + 1).map((n) => ({
    raceId: `${DATE}-${String(venue).padStart(2, "0")}-${String(n).padStart(2, "0")}`,
    venueCode: venue,
    raceNumber: n,
    startTime: `${10 + Math.floor(n / 2)}:${n % 2 ? "30" : "00"}`,
    entries: [1, 2, 3, 4, 5, 6].map((i) => ({ number: i, name: `テスト選手${i}`, grade: "B1", boatNumber: i, motorNumber: i })),
    predictions: {},
    exhibitionData: [],
    result: null,
  })),
});

async function open(page, { rows = [ROW(DATE), ROW("2026-09-29")], status = 200 } = {}) {
  const state = { status, calls: 0 };
  await page.route("**/rest/v1/tide_station_daily*", (route) => {
    state.calls += 1;
    return state.status === 200
      ? route.fulfill({ json: rows })
      : route.fulfill({ status: state.status, contentType: "application/json", body: JSON.stringify({ message: "stub failure" }) });
  });
  await page.clock.setFixedTime(new Date(`${DATE}T09:00:00+09:00`));
  await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edgeData(3) }));
  await page.goto("/venue/3");
  await expect(page.getByTestId("venue-tide-section")).toBeVisible({ timeout: 20000 });
  return state;
}

test("満潮と、上げ潮・下げ潮の時間帯を時刻の順に、締切の範囲に入る物だけ出す（表より上）", async ({ page }) => {
  const state = await open(page);
  const line = page.getByTestId("venue-tide-today");
  await expect(line).toHaveText(
    "今日の潮（推算）：満潮 13:12。締切の時刻別：上げ潮 10:30〜12:41／下げ潮 13:43〜16:00（満潮・干潮の前後30分のレースは除く）",
  );
  const above = await page.evaluate(() => {
    const a = document.querySelector('[data-testid="venue-tide-today"]');
    const b = document.querySelector('[data-testid="venue-tide-makuri"]');
    return Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(above).toBe(true);
  expect(state.calls).toBeGreaterThan(0);
});

test("取得の失敗は取得の失敗の部品を出し、表は出したまま。再読み込みで1行が出る", async ({ page }) => {
  const state = await open(page, { status: 500 });
  const section = page.getByTestId("venue-tide-section");
  await expect(section.locator(".inline-fetch-error")).toContainText("潮位のデータを読み込めませんでした");
  await expect(section.getByTestId("venue-tide-makuri")).toBeVisible();
  state.status = 200;
  await section.locator(".inline-fetch-error__retry").click();
  await expect(page.getByTestId("venue-tide-today")).toContainText("満潮 13:12");
});

test("行が無い（取り込みの前）は1行を出さず、表は出す", async ({ page }) => {
  await open(page, { rows: [] });
  const section = page.getByTestId("venue-tide-section");
  await expect(section.getByTestId("venue-tide-makuri")).toBeVisible();
  await expect(page.getByTestId("venue-tide-today")).toHaveCount(0);
  await expect(section.locator(".inline-fetch-error")).toHaveCount(0);
});

test("満潮・干潮が締切の範囲に無い日も、前置きつきで時間帯を出す（上げ潮だけの日・下げ潮だけの日）", async ({ page }) => {
  // 毎時ずっと上がる日（満潮・干潮は範囲の外の 0:10 と 23:50）
  const up = { ...ROW(DATE), hourly_cm: HOURLY.map((_, h) => 50 + h * 5), high_times: ["23:50:00"], high_cm: [170], low_times: ["00:10:00"], low_cm: [50] };
  await open(page, { rows: [up] });
  await expect(page.getByTestId("venue-tide-today")).toHaveText(
    "今日の潮（推算）：締切の時刻別：上げ潮 10:30〜16:00（満潮・干潮の前後30分のレースは除く）",
  );
});

test("全部下げ潮の日も出す（上げ潮の日だけを出さない）", async ({ page }) => {
  const down = { ...ROW(DATE), hourly_cm: HOURLY.map((_, h) => 170 - h * 5), high_times: ["00:10:00"], high_cm: [170], low_times: ["23:50:00"], low_cm: [50] };
  await open(page, { rows: [down] });
  await expect(page.getByTestId("venue-tide-today")).toHaveText(
    "今日の潮（推算）：締切の時刻別：下げ潮 10:30〜16:00（満潮・干潮の前後30分のレースは除く）",
  );
});

test("過去の日のページでは出さず、潮位表も読まない", async ({ page }) => {
  let calls = 0;
  await page.route("**/rest/v1/tide_station_daily*", (route) => {
    calls += 1;
    return route.fulfill({ json: [ROW("2026-09-24")] });
  });
  await page.goto("/races/2026-09-24/3", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("venue-tide-section")).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId("venue-tide-today")).toHaveCount(0);
  expect(calls).toBe(0);
});
