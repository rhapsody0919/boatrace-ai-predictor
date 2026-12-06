import { test, expect } from "./fixtures.js";

/**
 * 会場ページの「この日の水面傾向」の 1R〜12R の帯（VenueDayStrip、会場の特徴のレーン、オーナー承認 2026-12-05）。
 *
 * - 行は風・波・1着。列はレースの数（12）。直前情報や結果の無いレースは「·」
 * - 風は向きの矢印と風速、無風は●。波は cm。1着は確定したレースの艇番の札
 * - 今のレース（最後に観測したレース）の列だけ地を薄く
 *
 * Supabase の REST と Edge API を page.route で差し替える（venue-day-water-card.spec.js と同じ見本。本番へ繋がない）。
 */

const DATE = "2026-09-28";
const VENUE = 24;
const id = (n) => `${DATE}-${VENUE}-${String(n).padStart(2, "0")}`;

const edgeData = () => ({
  generatedAt: `${DATE}T00:00:00Z`,
  updatedAt: `${DATE}T00:00:00Z`,
  races: Array.from({ length: 12 }, (_, i) => i + 1).map((n) => ({
    raceId: id(n),
    venueCode: VENUE,
    raceNumber: n,
    startTime: `${10 + Math.floor(n / 2)}:${n % 2 ? "30" : "00"}`,
    entries: [1, 2, 3, 4, 5, 6].map((i) => ({ number: i, name: `テスト選手${i}`, grade: "B1", boatNumber: i, motorNumber: i })),
    predictions: {},
    exhibitionData: [],
    result: null,
  })),
});

// 1R〜8R が確定。1号艇の1着は 1・2（抜き）・4・5（恵まれ）・7 の5回、逃げは 1・4・7 の3回。万舟は 3R の1回
const RESULTS = [
  [1, 1, "逃げ", 1200], [2, 1, "抜き", 2400], [3, 3, "まくり", 15600], [4, 1, "逃げ", 900],
  [5, 1, "恵まれ", 3100], [6, 4, "差し", 4300], [7, 1, "逃げ", 1100], [8, 2, "差し", 2500],
].map(([n, rank1, technique, payout]) => ({
  race_id: id(n), rank1, payout_trio: payout, winning_technique: technique, race_status: null,
  actual_course_1: null, actual_course_2: null, actual_course_3: null, actual_course_4: null, actual_course_5: null, actual_course_6: null,
}));

// 直前情報: 1R〜9R。DB の風向は公式の画面の矢印の番号（「東」＝追い風、「西」＝向かい風、「北」＝横風）
const cond = (n, dir, speed, wave, hhmm) => ({
  race_id: id(n), wind_direction: dir, wind_speed: speed, wave_height: wave, weather_observed_at: `${DATE}T${hhmm}:00+09:00`,
});
const CONDITIONS = [
  cond(1, "東", 1, 1, "10:20"), cond(2, "東", 2, 1, "10:50"), cond(3, "北", 1, 1, "11:20"), cond(4, "無風", 0, 1, "11:50"),
  cond(5, "西", 2, 2, "12:20"), cond(6, "西", 3, 2, "12:50"), cond(7, "西", 3, 3, "13:20"), cond(8, "西", 4, 3, "13:50"),
  cond(9, "西", 4, 3, "14:20"),
];

async function open(page, { conditions = CONDITIONS, results = RESULTS, conditionsStatus = 200 } = {}) {
  await page.clock.setFixedTime(new Date(`${DATE}T09:00:00+09:00`));
  await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edgeData() }));
  await page.route("**/rest/v1/races?**", (route) => route.fulfill({ json: Array.from({ length: 12 }, (_, i) => ({ race_id: id(i + 1) })) }));
  await page.route("**/rest/v1/race_results?**", (route) => route.fulfill({ json: results }));
  await page.route("**/rest/v1/race_conditions?**", (route) =>
    conditionsStatus === 200 ? route.fulfill({ json: conditions }) : route.fulfill({ status: conditionsStatus, json: { message: "boom" } }),
  );
  await page.goto(`/venue/${VENUE}`);
  await expect(page.locator(".race-card")).toHaveCount(12, { timeout: 20000 });
}

test("帯: 12列、風・波・1着の行、今の列だけ地を薄く", async ({ page }) => {
  await open(page);
  const strip = page.getByTestId("venue-day-water-strip");
  await expect(strip).toBeVisible({ timeout: 20000 });
  await expect(strip).toContainText("1R");
  await expect(strip).toContainText("12R");
  // 1着の札は確定の8つ（1R〜8R）、9R〜12R は「·」
  const winners = page.getByTestId("venue-day-water-strip-winner");
  await expect(winners.locator(".rol-boat-badge")).toHaveCount(8);
  await expect(winners.locator(".vdw-strip__cell").nth(2)).toContainText("3");
  await expect(winners.locator(".vdw-strip__cell").nth(8)).toContainText("·");
  // 風: 9R は向かい風 4m（矢印と数字）、4R は無風（●）、10R〜は「·」
  const wind = page.getByTestId("venue-day-water-strip-wind").locator(".vdw-strip__cell");
  await expect(wind).toHaveCount(12);
  await expect(wind.nth(8)).toContainText("4");
  await expect(wind.nth(8).locator("svg")).toHaveCount(1);
  await expect(wind.nth(3)).toContainText("●");
  await expect(wind.nth(9)).toContainText("·");
  // 波: 9R は 3cm
  const wave = page.getByTestId("venue-day-water-strip-wave").locator(".vdw-strip__cell");
  await expect(wave.nth(8)).toContainText("3");
  // 今のレース（9R）の列だけ地を薄く（見出し・風・波・1着の4行）
  await expect(strip.locator(".is-current")).toHaveCount(4);
  await expect(strip).toContainText("→ 追い風");
});

test("1440px: 帯は下の数字と同じ 720px まで（列が離れすぎない）", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  const strip = page.getByTestId("venue-day-water-strip");
  await expect(strip).toBeVisible({ timeout: 20000 });
  const box = await strip.boundingBox();
  expect(box.width).toBeLessThanOrEqual(720);
});

test("直前情報が無い日は帯を出さない（結果の数字は出す）", async ({ page }) => {
  await open(page, { conditions: [] });
  await expect(page.getByTestId("venue-day-water-tiles")).toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId("venue-day-water-strip")).toHaveCount(0);
});
