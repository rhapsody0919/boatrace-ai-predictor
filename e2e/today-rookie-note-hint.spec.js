// /today の「今日走る新人」のカードで、図と数字の読み方の長い注記（縦の軸・デビューの意味・走数の数え方）を見出しの「?」に畳み、
// 初めは画面に出さない。「?」を押すと読める。点線（新人全体の平均＝比べる基準）の1文は画面に残す（design-system §14、#5134 と同じ形）
import { test, expect } from "./fixtures.js";

test.describe.configure({ timeout: 120_000 });

const DATE = "2026-12-10";
const NOW = new Date(`${DATE}T03:00:00Z`); // JST 12:00
const rid = (v, n) => `${DATE}-${String(v).padStart(2, "0")}-${String(n).padStart(2, "0")}`;
const RUNS = [
  [5101, 3, 4, "12:14", 3],
  [5102, 4, 4, "12:55", 4],
];
const ROOKIES = RUNS.map(([id, v, n]) => ({
  racer_id: id,
  first_run_date: "2025-10-03",
  runs_before: 188,
  monthly_top3: [{ m: "2026-12", n: 12, top3: 3 }],
  race_ids: [rid(v, n)],
}));
const RACE_ROWS = RUNS.map(([, v, n, t]) => ({ race_id: rid(v, n), venue_code: v, race_number: n, start_time: `${t}:00`, cancellation_status: null }));
const ENTRIES = RUNS.map(([id, v, n, , b]) => ({ race_id: rid(v, n), boat_number: b, racer_id: id, player_name: `新人${id}`, grade: "B2" }));
const DAILY = [{ race_date: "2026-12-09", rookie_monthly_avg: [{ m: "2026-12", n: 500, top3: 70 }] }];

const NOTE = "図の縦は0〜60%で固定";
const LEGEND = "図の縦は0〜60%。点線は、記録上のデビューから2年以内の新人全体の、月ごとの3着以内の割合";

for (const [name, size] of [["1440", { width: 1440, height: 900 }], ["375", { width: 375, height: 812 }]]) {
  test(`${name}px: /today の新人のカードの長い注記は「?」の中。点線の説明と断りは出したまま`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.clock.setFixedTime(NOW);
    await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
    await page.route("**/rest/v1/rookie_daily?*", (route) => route.fulfill({ json: ROOKIES }));
    await page.route("**/rest/v1/outer_alert_daily?*", (route) => route.fulfill({ json: DAILY }));
    await page.route("**/rest/v1/races?*", (route) => route.fulfill({ json: RACE_ROWS }));
    await page.route("**/rest/v1/race_entries?*", (route) => route.fulfill({ json: ENTRIES }));
    await page.goto("/today");
    const card = page.getByTestId("outer-rookie-today");
    await expect(card).toBeVisible({ timeout: 30000 });
    await expect(card.getByText(LEGEND)).toBeVisible();
    await expect(page.getByTestId("outer-alert-disc")).toContainText("今日の結果を保証するものではありません");
    await expect(page.getByText(NOTE)).toHaveCount(0);
    await card.locator("h2").getByRole("button", { name: "用語の説明を見る" }).click();
    await expect(page.locator(".term-hint__popover")).toContainText(NOTE);
    await expect(page.locator(".term-hint__popover")).toContainText("走数には失格・欠場の走も含みます");
  });
}
