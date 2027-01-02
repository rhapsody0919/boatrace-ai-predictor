import { test, expect } from "./fixtures.js";

/**
 * /today のイン崩れ注意度の欄と注目レースが、朝の一覧に写した時の値でなく、今の締切と中止で出る（2027-01-02 に締切が2〜3分ずれ、中止12レースが件数に残った）。
 *   - 当日: 締切・並び・締切済みは races.start_time。中止が確定したレースは一覧・会場の表・総数・注目レースから外す。中止の疑い（tentative）は残す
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

async function open(page, date, { failed = false } = {}) {
  const races = TABLE.map(([v, n, start_time, pct, level]) => ({ race_id: id(date, v, n), venue_code: v, race_number: n, start_time, pct, n: 12000, level, round: "other" }));
  await page.route("**/rest/v1/morning_digest_days*", (route) => route.fulfill({
    json: { digest_date: date, generated_at: `${date}T00:00:00Z`, window_days: 362, flying_data_complete: true, suppressed_venues: [], notes: { inCaution: { version: 1, through: "2026-11-18", basePct: 45, racesTotal: 10, counted: races.length, races } } },
  }));
  await page.route("**/rest/v1/morning_digest_rows*", (route) => route.fulfill({ json: [] }));
  await page.route(/\/rest\/v1\/race_results\?/, (route) => route.fulfill({ json: [] }));
  await page.route(/\/rest\/v1\/races\?.*cancellation_status/, (route) => failed
    ? route.fulfill({ status: 500, json: { message: "boom" } })
    : route.fulfill({ json: TABLE.map(([v, n, , , , start_time, cancellation_status]) => ({ race_id: id(date, v, n), venue_code: v, race_number: n, start_time, cancellation_status })) }));
  await page.clock.setFixedTime(NOW);
  await page.goto(`/today?date=${date}`);
  const box = page.getByTestId("today-in-caution");
  await expect(box).toBeVisible({ timeout: 30000 });
  const high = box.locator(".digest-section").filter({ hasText: "イン崩れ注意度が「崩れやすい」のレース" });
  const featured = page.getByRole("region", { name: "今日の注目レース", exact: true });
  return { box, high, featured, times: high.locator(":scope > .today-caution-races .today-caution-races__time") };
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
  await expect(box).not.toContainText("中止");
  await expect(featured).toContainText("戸田 5R");
  await expect(featured).toContainText("締切 12:03");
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
