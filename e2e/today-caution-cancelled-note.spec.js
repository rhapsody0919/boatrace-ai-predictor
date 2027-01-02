import { test, expect } from "./fixtures.js";

/**
 * 当日、朝の後に中止になったレースを外した時の断りと、選手のカードの締切（/my の部品）。
 *   - /today の注意度の欄: 「中止で外したレース N件」を1行出す。全部が中止でも欄ごと消さず、その1行を残す。過去日は出さない
 *   - /today: 今の締切と中止が取れない時は、出している締切と中止が朝の時点のものだと書く
 *   - /my の「逃げが堅い選手」: カードの締切と「未確定」の扱いは今の締切
 */
test.describe.configure({ timeout: 120_000 });

const TODAY = "2026-11-20";
const NOW = new Date(`${TODAY}T03:00:00Z`); // JST 12:00
const pad = (n) => String(n).padStart(2, "0");
// [会場, R, 朝の締切, 段, 今の締切, 中止の印]
const TABLE = [
  [2, 5, "11:58:00", "high", "12:03:00", null],
  [2, 9, "14:00:00", "high", "14:00:00", "confirmed"],
  [4, 8, "13:00:00", "mid", "13:00:00", "confirmed"],
  [4, 9, "13:30:00", "low", "13:30:00", "tentative"],
];

async function open(page, path, { date = TODAY, failed = false, allCancelled = false } = {}) {
  const id = (v, n) => `${date}-${pad(v)}-${pad(n)}`;
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:my", JSON.stringify({ version: 1, scene: "my", items: [{ card: "my.digestNige" }] }));
  });
  const races = TABLE.map(([v, n, start_time, level]) => ({ race_id: id(v, n), venue_code: v, race_number: n, start_time, pct: 50, n: 12000, level, round: "other" }));
  await page.route("**/rest/v1/morning_digest_days*", (route) => route.fulfill({
    json: { digest_date: date, generated_at: `${date}T00:00:00Z`, venue_count: 2, race_count: 10, window_days: 362, flying_data_complete: true, suppressed_venues: [], notes: { inCaution: { version: 1, through: "2026-11-18", basePct: 45, racesTotal: 10, counted: races.length, races } } },
  }));
  await page.route("**/rest/v1/morning_digest_rows*", (route) => route.fulfill({ json: [{
    digest_date: date, section: "nige", rank: 1, race_id: id(2, 5), venue_code: 2, race_number: 5, start_time: "11:58:00", racer_id: 4000, racer_name: "試験　選手", grade: "A1",
    boat_number: 1, course: 1, metric_value: 70, metric_expected: 50, metric_skill_delta: 5, metric_venue_baseline: 50, metric_predicted: 70, sample_size: 50, is_small_sample: false,
    metric_wilson_lower: 60, rate_90d: 70, sample_size_90d: 6, motor_2rate: 21.4, volatility_percentile: 73, detail: {}, motor_race_count: null, in_caution_pct: 50, in_caution_n: 12000, in_caution_level: "high",
  }] }));
  await page.route(/\/rest\/v1\/race_results\?/, (route) => route.fulfill({ json: [] }));
  await page.route(/\/rest\/v1\/races\?.*cancellation_status/, (route) => failed
    ? route.fulfill({ status: 500, json: { message: "boom" } })
    : route.fulfill({ json: TABLE.map(([v, n, , , start_time, status]) => ({ race_id: id(v, n), venue_code: v, race_number: n, start_time, cancellation_status: allCancelled ? "confirmed" : status })) }));
  await page.clock.setFixedTime(NOW);
  await page.goto(path, { waitUntil: "domcontentloaded" });
}
const note = (page) => page.getByTestId("today-caution-cancelled");

test("中止で外した件数を1行出す（中止の疑いは数に入れない）", async ({ page }) => {
  await open(page, "/today");
  await expect(note(page)).toHaveText("中止で外したレース 2件", { timeout: 30000 });
  await expect(page.getByTestId("today-in-caution")).toContainText("8レース中2レース");
});

test("全部が中止でも、欄ごと消さずに件数を残す", async ({ page }) => {
  await open(page, "/today", { allCancelled: true });
  await expect(page.getByRole("heading", { name: "今日のイン崩れ注意度" })).toBeVisible({ timeout: 30000 });
  await expect(note(page)).toHaveText("中止で外したレース 4件");
});

test("今の値が取れない時は、締切と中止が朝の時点のものだと書く", async ({ page }) => {
  await open(page, "/today", { failed: true });
  await expect(page.getByText("締切と中止は朝の時点のもの")).toBeVisible({ timeout: 30000 });
  await expect(note(page)).toHaveCount(0);
});

test("過去日は中止の行を残すので、外した件数は出さない", async ({ page }) => {
  await open(page, "/today?date=2026-11-19", { date: "2026-11-19" });
  await expect(page.getByTestId("today-in-caution").getByText("中止").first()).toBeVisible({ timeout: 30000 });
  await expect(note(page)).toHaveCount(0);
});

test("/my の選手のカードも今の締切で出す", async ({ page }) => {
  await open(page, "/my");
  const card = page.getByTestId("my-digest-nige").locator(".digest-card");
  await expect(card.locator(".digest-card__deadline")).toHaveText("締切 12:03", { timeout: 30000 });
  await expect(card.getByTestId("digest-result")).toContainText("レースの後に出ます");
});
