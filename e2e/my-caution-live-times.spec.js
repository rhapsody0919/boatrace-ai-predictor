import { test, expect } from "./fixtures.js";

/**
 * /my の「今日のイン崩れ注意度」が、朝の一覧に写した時の値でなく、今日のレースの今の締切と中止で出る（/today の欄と同じ扱い）。
 *   - 締切・並び・締切前の絞りは今の締切。中止が確定したレースは件数と札から外す。中止の疑い（tentative）は残す
 *   - 今日のレースの取得だけ失敗したら、朝の値のまま出す（部品を失敗の表示にしない）
 */
test.describe.configure({ timeout: 120_000 });

const TODAY = "2026-11-20";
const NOW = new Date(`${TODAY}T03:00:00Z`); // JST 12:00
const pad = (n) => String(n).padStart(2, "0");
// [会場, R, 朝の締切, 段, 今の締切, 中止の印]
const TABLE = [
  [2, 5, "11:58", "high", "12:03", null], // 朝の値なら締切済み
  [4, 6, "12:01", "high", "12:10", "tentative"],
  [4, 2, "12:02", "high", "11:59", null], // 今は締切済み
  [2, 9, "14:00", "high", "14:00", "confirmed"],
  [4, 8, "13:00", "low", "13:00", "confirmed"],
  [4, 9, "13:30", "low", "13:30", null],
];

async function open(page, { failed = false, allCancelled = false } = {}) {
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:my", JSON.stringify({ version: 1, scene: "my", items: [{ card: "my.todayInCaution" }] }));
  });
  const races = TABLE.map(([v, n, time, level]) => ({ race_id: `${TODAY}-${pad(v)}-${pad(n)}`, venue_code: v, race_number: n, start_time: `${time}:00`, pct: 50, n: 12000, level, round: "other" }));
  await page.route("**/rest/v1/morning_digest_days*", (route) => route.fulfill({
    json: { digest_date: TODAY, generated_at: `${TODAY}T00:00:00Z`, window_days: 362, flying_data_complete: true, suppressed_venues: [], notes: { inCaution: { version: 1, through: "2026-11-18", basePct: 45, racesTotal: 10, counted: races.length, races } } },
  }));
  await page.route("**/rest/v1/morning_digest_rows*", (route) => route.fulfill({ json: [] }));
  const data = [2, 4].map((v) => ({
    place_cd: v,
    races: TABLE.filter((r) => r[0] === v).map(([, n, , , startTime, status]) => ({ raceNo: n, date: TODAY, placeCd: v, startTime, cancellationStatus: allCancelled ? "confirmed" : status, result: null, racers: [] })),
  }));
  await page.route(/\/api\/races\/today|\/rest\/v1\/rpc\/get_today_races/, (route) => failed
    ? route.fulfill({ status: 500, json: { success: false } })
    : route.fulfill({ json: { success: true, data } }));
  await page.clock.setFixedTime(NOW);
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  const box = page.locator(".my-caution");
  await expect(box).toBeVisible({ timeout: 30000 });
  const band = (level) => box.locator(`.my-caution__band--${level}`);
  return { label: (level) => band(level).locator(".my-caution__label"), chips: (level) => band(level).locator(".my-caution__chip") };
}

test("今の締切で並べ、中止のレースを件数と札から外す", async ({ page }) => {
  const { label, chips } = await open(page);
  await expect(chips("high")).toHaveText([/12:03.*戸田 5R/, /12:10.*平和島 6R/]);
  await expect(label("high")).toContainText("3件");
  await expect(label("low")).toContainText("1件");
  await expect(chips("low")).toHaveText([/13:30.*平和島 9R/]);
});

test("今日のレースの取得だけ失敗したら、朝の値のまま出す", async ({ page }) => {
  const { label, chips } = await open(page, { failed: true });
  await expect(chips("high")).toHaveText([/12:01.*平和島 6R/, /12:02.*平和島 2R/, /14:00.*戸田 9R/]);
  await expect(label("high")).toContainText("4件");
  await expect(page.locator(".my-part .inline-fetch-error")).toHaveCount(0);
});

test("全部中止の日は「まだ無い」にせず0件で出す", async ({ page }) => {
  const { label, chips } = await open(page, { allCancelled: true });
  await expect(label("high")).toContainText("0件");
  await expect(chips("high")).toHaveCount(0);
});
