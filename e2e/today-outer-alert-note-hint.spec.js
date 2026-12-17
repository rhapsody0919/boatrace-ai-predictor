// /today の「外枠が絡みやすいレース」のカードで、過去の割合の長い注記（期間・基準・外す条件・上位約6〜7%）を「?」に畳み、
// 初めは画面に出さない。「?」を押すと読める。「舟券の買い目ではありません」は断りなので畳まず出し続ける（design-system §14、オーナー 2026-11-30）
import { test, expect } from "./fixtures.js";

test.describe.configure({ timeout: 120_000 });

const DATE = "2026-12-10";
const NOW = new Date(`${DATE}T03:00:00Z`); // JST 12:00
const rid = (v, n) => `${DATE}-${String(v).padStart(2, "0")}-${String(n).padStart(2, "0")}`;
const RACES = [
  [3, 5, "12:14", 1, 2],
  [5, 4, "12:41", 0, null],
  [6, 7, "13:08", null, 1],
];
const PRED = RACES.map(([v, n, , a5, a6]) => ({ race_id: rid(v, n), racer_ids: [1, 2, 3, 4, 5005, 5006], alert5_band: a5, alert6_band: a6 }));
const RACE_ROWS = RACES.map(([v, n, t]) => ({ race_id: rid(v, n), venue_code: v, race_number: n, start_time: `${t}:00`, cancellation_status: null }));
const ENTRIES = RACES.flatMap(([v, n]) => [5, 6].map((b) => ({ race_id: rid(v, n), boat_number: b, player_name: `選手${v}-${b}`, grade: "A1" })));

const NOTE = "欠場・中止になったレースは一覧と結果から外します";
const NOTBUY = "舟券の買い目ではありません";

for (const [name, size] of [["1440", { width: 1440, height: 900 }], ["375", { width: 375, height: 812 }]]) {
  test(`${name}px: /today の外枠のカードの長い注記は「?」の中。断りは出したまま`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.clock.setFixedTime(NOW);
    await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
    await page.route("**/rest/v1/outer_alert_predictions*", (route) => route.fulfill({ json: PRED }));
    await page.route("**/rest/v1/races?*", (route) => route.fulfill({ json: RACE_ROWS }));
    await page.route("**/rest/v1/race_entries?*", (route) => route.fulfill({ json: ENTRIES }));
    await page.goto("/today");
    const card = page.getByTestId("outer-alert-today");
    await expect(card).toBeVisible({ timeout: 30000 });
    await expect(card.getByText(NOTBUY)).toBeVisible();
    await expect(page.getByTestId("outer-alert-disc")).toContainText("今日の結果を保証するものではありません");
    await expect(card.getByText("5号艇 38.2%・6号艇 30.4%")).toBeVisible(); // 比べる基準は畳まない
    await expect(page.getByText(NOTE)).toHaveCount(0);
    await card.locator("h2").getByRole("button").click();
    await expect(page.getByText(NOTE)).toBeVisible();
    await expect(page.getByText("上位約6〜7%")).toBeVisible();
  });
}
