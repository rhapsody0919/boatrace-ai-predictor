import { test, expect } from "./fixtures.js";

/**
 * /today の頭の「〜会場 〜レース」と、注意度の「〜レース中〜レース」が、当日は中止が確定したレースを除いた今の数で出る。
 *   - 注意度の付いていないレースの中止も総数から外す。全レース中止の会場は会場数からも外す
 *   - 今日のレースの取得の失敗・応答が別の日の物・過去日は、朝の数のまま。過去日でなければ、頭と注意度の総数に「（朝の時点）」を付ける
 */
test.describe.configure({ timeout: 120_000 });

const TODAY = "2026-11-20";
const NOW = new Date(`${TODAY}T03:00:00Z`); // JST 12:00
const pad = (n) => String(n).padStart(2, "0");
// [会場, R, 締切, 段（null は注意度なし）, 中止の印]
const TABLE = [
  [2, 5, "13:00", "high", null],
  [2, 6, "13:30", "high", "confirmed"],
  [2, 7, "14:00", null, "tentative"],
  [2, 8, "14:30", null, "confirmed"],
  [4, 1, "13:10", "low", "confirmed"],
  [4, 2, "13:40", null, "confirmed"],
];

async function open(page, { date = TODAY, failed = false, racesDate = date } = {}) {
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  const id = (v, n) => `${date}-${pad(v)}-${pad(n)}`;
  const races = TABLE.filter((r) => r[3]).map(([v, n, time, level]) => ({ race_id: id(v, n), venue_code: v, race_number: n, start_time: `${time}:00`, pct: 50, n: 12000, level, round: "other" }));
  await page.route("**/rest/v1/morning_digest_days*", (route) => route.fulfill({
    json: { digest_date: date, generated_at: `${date}T00:00:00Z`, venue_count: 2, race_count: 6, window_days: 362, flying_data_complete: true, suppressed_venues: [], notes: { inCaution: { version: 1, through: "2026-11-18", basePct: 45, racesTotal: 6, counted: races.length, races } } },
  }));
  await page.route("**/rest/v1/morning_digest_rows*", (route) => route.fulfill({ json: [] }));
  await page.route(/\/rest\/v1\/race_results\?/, (route) => route.fulfill({ json: [] }));
  await page.route(/\/rest\/v1\/races\?.*cancellation_status/, (route) => route.fulfill({
    json: TABLE.filter((r) => r[3]).map(([v, n, start_time, , cancellation_status]) => ({ race_id: id(v, n), venue_code: v, race_number: n, start_time, cancellation_status })),
  }));
  const data = [2, 4].map((v) => ({
    place_cd: v,
    races: TABLE.filter((r) => r[0] === v).map(([, n, startTime, , cancellationStatus]) => ({ raceNo: n, date: racesDate, placeCd: v, startTime, cancellationStatus, result: null, racers: [] })),
  }));
  await page.route(/\/api\/races\/today|\/rest\/v1\/rpc\/get_today_races/, (route) => failed
    ? route.fulfill({ status: 500, json: { success: false } })
    : route.fulfill({ json: { success: true, data } }));
  await page.clock.setFixedTime(NOW);
  await page.goto(`/today?date=${date}`);
  const box = page.getByTestId("today-in-caution");
  await expect(box).toBeVisible({ timeout: 30000 });
  return { box, head: page.locator(".morning-digest__date") };
}

test("当日は中止が確定したレースを除いた数で出す", async ({ page }) => {
  const { box, head } = await open(page);
  await expect(head).toContainText("1会場 2レース");
  await expect(box).toContainText("注意度別のレース数（2レース中1レース）");
  await expect(page.getByText("（朝の時点）")).toHaveCount(0);
});

for (const [name, options] of [["取得に失敗", { failed: true }], ["応答が別の日", { racesDate: "2026-11-19" }]]) {
  test(`${name}したら朝の数のまま、注意度のあるレースの中止だけ引く`, async ({ page }) => {
    const { box, head } = await open(page, options);
    await expect(box).toContainText("注意度別のレース数（4レース中1レース）");
    await expect(head).toContainText("2会場 6レース");
    await expect(head).toContainText("6レース（朝の時点）");
    await expect(box).toContainText("4レース中1レース）（朝の時点）");
  });
}

test("過去日は朝の数のまま", async ({ page }) => {
  const { box, head } = await open(page, { date: "2026-11-19" });
  await expect(box.getByText("中止").first()).toBeVisible({ timeout: 30000 });
  await expect(box).toContainText("注意度別のレース数（6レース中3レース）");
  await expect(head).toContainText("2会場 6レース");
  await expect(page.getByText("（朝の時点）")).toHaveCount(0);
});
