// /today の「今日走る新人」のカードの頭の3行の説明のうち、並びの説明（締切前を近い順に…着順は確定すると入ります）と右の図の説明
// （月ごとの3着以内の割合・走数が少ない月はぶれる）を見出しの「?」に畳む。画面に残すのは人数の1文。初めは説明が見えず、「?」を押すと出る
// （取りまとめの指示 2026-12-18、design-system §14 の注記は「?」へ、#5138 と同じ形）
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

const LEAD = "記録上のデビューから2年以内の選手（今日 2人、うち締切前 2人）";
const ORDER = "締切前を近い順に、その下に締切を過ぎた走を新しい順に出し、着順は確定すると入ります";
const FIG = "走数が少ない月は大きくぶれます";

for (const [name, size] of [["1440", { width: 1440, height: 900 }], ["375", { width: 375, height: 812 }]]) {
  test(`${name}px: /today の新人のカードの頭は人数の1文だけ。並びと図の説明は「?」の中`, async ({ page }) => {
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
    await expect(card.getByText(LEAD)).toBeVisible();
    await expect(page.getByText(ORDER)).toHaveCount(0);
    await expect(page.getByText(FIG)).toHaveCount(0);
    await card.locator("h2").getByRole("button", { name: "用語の説明を見る" }).click();
    const pop = page.locator(".term-hint__popover");
    await expect(pop).toContainText(ORDER);
    await expect(pop).toContainText(FIG);
    await expect(pop).toContainText("図の縦は0〜60%で固定");
  });
}
