import { test, expect } from "./fixtures.js";

/**
 * /today のイン崩れ注意度の欄と注目レースが、朝の一覧に写した時の値でなく、今の締切と中止で出る（2027-01-02 に締切が2〜3分ずれ、中止12レースが件数に残った）。
 *   - 当日: 締切・並び・締切済みは races.start_time。中止が確定したレースは一覧・会場の表・総数・注目レースから外す。中止の疑い（tentative）は残す
 *   - 選手のカード（逃げ・まくり・逃がし）の締切と「未確定」の扱いも、注目レースと同じ今の締切
 *   - 後の回で取れたら今の値に変わり、注目レースが中止なら選び直す。一度取れた後の失敗では、今の値のまま
 *   - 取得の失敗: 朝の値のまま出す。過去日: 朝の値のまま（中止の行も残す）
 */
test.describe.configure({ timeout: 120_000 });

const TODAY = "2026-11-20";
const NOW = new Date(`${TODAY}T03:00:00Z`); // JST 12:00
const id = (date, v, n) => `${date}-${String(v).padStart(2, "0")}-${String(n).padStart(2, "0")}`;
// [会場, R, 朝の締切, 割合, 段, 今の締切, 中止の印]
const TABLE = [
  [2, 9, "14:00:00", 70, "high", "14:00:00", "confirmed"], // 朝の値ならこれが注目レース
  [2, 5, "11:58:00", 66, "high", "12:03:00", null], // 朝の値なら締切済み
  [4, 6, "12:01:00", 60, "high", "12:10:00", "tentative"],
  [4, 2, "12:02:00", 68, "high", "11:59:00", null], // 今は締切済み
  [4, 8, "13:00:00", 30, "low", "13:00:00", "confirmed"],
  [4, 9, "13:30:00", 28, "low", "13:30:00", null],
];

// 選手の節の行（戸田 5R。朝の締切 11:58 なら「未確定」、今の締切 12:03 なら締切前）
const racerRows = (date) => [["nige", 1], ["makuri", 4], ["nigashi", 2], ["nigashi", 3]].map(([section, course], i) => ({
  digest_date: date, section, rank: i + 1, race_id: id(date, 2, 5), venue_code: 2, race_number: 5, start_time: "11:58:00",
  racer_id: 4000 + i, racer_name: "試験　選手", grade: "A1", boat_number: course, course, metric_value: 30, metric_expected: 10, metric_skill_delta: 5,
  metric_venue_baseline: 10, metric_predicted: 30, sample_size: 50, is_small_sample: false, metric_wilson_lower: 16, rate_90d: 33, sample_size_90d: 6,
  motor_2rate: 21.4, volatility_percentile: 73, detail: {}, motor_race_count: null, in_caution_pct: 66, in_caution_n: 12000, in_caution_level: "high",
}));

/** api.failed を後から変えると、次の回（60秒ごと。nextPoll）の races の応答が変わる */
async function open(page, date, { failed = false, cancelled = true } = {}) {
  const api = { failed };
  const races = TABLE.map(([v, n, start_time, pct, level]) => ({ race_id: id(date, v, n), venue_code: v, race_number: n, start_time, pct, n: 12000, level, round: "other" }));
  await page.route("**/rest/v1/morning_digest_days*", (route) => route.fulfill({
    json: { digest_date: date, generated_at: `${date}T00:00:00Z`, window_days: 362, flying_data_complete: true, suppressed_venues: [], notes: { inCaution: { version: 1, through: "2026-11-18", basePct: 45, racesTotal: 10, counted: races.length, races } } },
  }));
  await page.route("**/rest/v1/morning_digest_rows*", (route) => route.fulfill({ json: racerRows(date) }));
  await page.route(/\/rest\/v1\/race_results\?/, (route) => route.fulfill({ json: [] }));
  await page.route(/\/rest\/v1\/races\?.*cancellation_status/, (route) => api.failed
    ? route.fulfill({ status: 500, json: { message: "boom" } })
    : route.fulfill({ json: TABLE.map(([v, n, , , , start_time, cancellation_status]) => ({ race_id: id(date, v, n), venue_code: v, race_number: n, start_time, cancellation_status: cancelled ? cancellation_status : null })) }));
  await page.clock.install({ time: NOW });
  await page.goto(`/today?date=${date}`);
  const box = page.getByTestId("today-in-caution");
  await expect(box).toBeVisible({ timeout: 30000 });
  const high = box.locator(".digest-section").filter({ hasText: "イン崩れ注意度が「崩れやすい」のレース" });
  const featured = page.getByRole("region", { name: "今日の注目レース", exact: true });
  const nextPoll = () => page.clock.fastForward(61_000);
  return { api, nextPoll, box, high, featured, times: high.locator(":scope > .today-caution-races .today-caution-races__time") };
}

test("当日は今の締切で並べ、中止のレースを一覧・表・総数・注目レースから外す", async ({ page }) => {
  const { box, high, featured, times } = await open(page, TODAY);
  await expect(high.locator(".digest-section__count")).toHaveText("3件");
  await expect(times).toHaveText(["12:03", "12:10"]);
  const closed = high.locator("details", { hasText: "締切済み" });
  await expect(closed.locator("summary")).toContainText("締切済み 1件");
  await expect(closed).toContainText("11:59");
  await expect(box).toContainText("注意度別のレース数（8レース中4レース）");
  await expect(box.locator(".today-caution-venues tfoot td")).toHaveText(["3", "0", "1"]);
  await expect(box.getByTestId("caution-result").filter({ hasText: "中止" })).toHaveCount(0); // 中止の行は残さない
  await expect(featured).toContainText("戸田 5R");
  await expect(featured).toContainText("締切 12:03");
});

test("選手のカードの締切と「未確定」の扱いも、今の締切にする", async ({ page }) => {
  const { featured } = await open(page, TODAY);
  await expect(featured).toContainText("締切 12:03");
  await page.getByTestId("nigashi-course3").locator("summary").click();
  const cards = page.locator(".digest-card");
  await expect(cards).toHaveCount(4);
  await expect(cards.locator(".digest-card__deadline")).toHaveText(Array(4).fill("締切 12:03"));
  await expect(cards.getByTestId("digest-result")).toHaveText(Array(4).fill(/レースの後に出ます/));
});

test("最初の取得が失敗し、次の回で中止と分かったら、注目レースを選び直す", async ({ page }) => {
  const { api, nextPoll, featured, times } = await open(page, TODAY, { failed: true });
  await expect(page.getByText("紹介のレースの結果を読み込めませんでした")).toBeVisible({ timeout: 30000 });
  await expect(featured).toContainText("戸田 9R");
  api.failed = false;
  await nextPoll();
  await expect(featured).toContainText("戸田 5R", { timeout: 30000 });
  await expect(featured).toContainText("締切 12:03");
  await expect(times).toHaveText(["12:03", "12:10"]);
});

test("一度取れた後に取得が失敗しても、今の締切のまま（結果も中止もまだ無い朝）", async ({ page }) => {
  const { api, nextPoll, times } = await open(page, TODAY, { cancelled: false });
  await expect(times).toHaveText(["12:03", "12:10", "14:00"]);
  api.failed = true;
  await nextPoll();
  await expect(page.getByText("紹介のレースの結果を読み込めませんでした")).toBeVisible({ timeout: 30000 });
  await expect(times).toHaveText(["12:03", "12:10", "14:00"]);
});

test("今の締切の取得に失敗したら、朝の値のまま出す", async ({ page }) => {
  const { box, high, featured, times } = await open(page, TODAY, { failed: true });
  await expect(page.getByText("紹介のレースの結果を読み込めませんでした")).toBeVisible({ timeout: 30000 });
  await expect(high.locator(".digest-section__count")).toHaveText("4件");
  await expect(times).toHaveText(["12:01", "12:02", "14:00"]);
  await expect(box).toContainText("10レース中6レース");
  await expect(featured).toContainText("戸田 9R");
});

test("過去日は朝の値のまま、中止の行も件数に残す", async ({ page }) => {
  const { box, high, featured, times } = await open(page, "2026-11-19");
  await expect(box.getByText("中止").first()).toBeVisible({ timeout: 30000 });
  await expect(high.locator(".digest-section__count")).toHaveText("4件");
  await expect(times).toHaveText(["11:58", "12:01", "12:02", "14:00"]);
  await expect(box).toContainText("10レース中6レース");
  await expect(featured).toContainText("戸田 9R");
});
