import { test, expect } from "./fixtures.js";

/**
 * トップの外枠アラートと今日走る新人が、時刻で出す面（src/pure/outerAlertPhase.js）。
 *   - JST 03:00・今日の行がまだ無い: 偽の「アラートなし」を出さず「朝に出ます」と昨日の結果、新人も「朝に出ます」
 *   - JST 21:30・全部の締切の後: トップにも今日の確定分（結果つき）を出し、空の一覧にしない
 * 既存の outer-alert-today.spec.js の期待は変えない（その試験は JST 12:00 の0件）。
 */
test.describe.configure({ timeout: 120_000 });

const TODAY = "2026-12-10";
const YDAY = "2026-12-09";
const rid = (d, v, n) => `${d}-${String(v).padStart(2, "0")}-${String(n).padStart(2, "0")}`;
const row = (d, v, n, start) => ({
  pred: { race_id: rid(d, v, n), racer_ids: [1, 2, 3, 4, 5005, 5006], alert5_band: 2, alert6_band: null },
  race: { race_id: rid(d, v, n), venue_code: v, race_number: n, start_time: `${start}:00`, cancellation_status: null },
  result: { race_id: rid(d, v, n), rank1: 1, rank2: 5, rank3: 3, rank4: 2, rank5: 4, rank6: 6 },
  entry: { race_id: rid(d, v, n), boat_number: 5, player_name: `選手${v}`, grade: "A1" },
});
const mk = (d, specs) => specs.map(([v, n, t]) => row(d, v, n, t));

async function serve(page, now, { today = [], yesterday = [] }) {
  await page.clock.setFixedTime(new Date(now));
  const all = [...today, ...yesterday];
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/outer_alert_predictions*", (route) => {
    const url = route.request().url();
    const rows = url.includes(`race_date=eq.${YDAY}`) ? yesterday : today;
    return route.fulfill({ json: rows.map((r) => r.pred) });
  });
  await page.route("**/rest/v1/races?*", (route) => route.fulfill({ json: all.map((r) => r.race) }));
  await page.route("**/rest/v1/race_results?*", (route) => route.fulfill({ json: all.map((r) => r.result) }));
  await page.route("**/rest/v1/race_entries?*", (route) => route.fulfill({ json: all.map((r) => r.entry) }));
}

test("深夜: 今日の行が無いときは「朝に出ます」と昨日の結果を出し、偽の「アラートなし」を出さない", async ({ page }) => {
  await serve(page, `${TODAY}T03:00:00+09:00`, { yesterday: mk(YDAY, [[2, 12, "20:00"], [3, 11, "19:30"]]) });
  await page.goto("/");
  const card = page.getByTestId("outer-alert-today");
  await expect(card.getByTestId("outer-alert-not-ready")).toContainText("朝（8時ごろ）に出ます", { timeout: 30000 });
  await expect(card).not.toContainText("基準を超えた艇がいませんでした");
  await expect(card.getByTestId("outer-alert-yesterday")).toContainText("昨日（12月9日）のアラート 2件");
  await expect(card.getByTestId("outer-alert-yesterday").locator("li")).toHaveCount(2);
  await expect(page.getByTestId("outer-alert-disc")).toContainText("今日の結果を保証するものではありません");
  await expect(page.getByTestId("outer-rookie-not-ready")).toContainText("朝（8時ごろ）の出走表の取り込みの後");
});

test("夜: 全部の締切の後でも、トップに今日の確定分（結果つき）を出す", async ({ page }) => {
  await serve(page, `${TODAY}T21:30:00+09:00`, { today: mk(TODAY, [[2, 1, "10:40"], [3, 5, "12:14"], [4, 9, "20:00"]]) });
  await page.goto("/");
  const card = page.getByTestId("outer-alert-today");
  await expect(card).toContainText("今日の分はすべて締切を過ぎました", { timeout: 30000 });
  await expect(card).toContainText("確定 3件中");
  await expect(card.locator(".outer-alert__list li")).toHaveCount(3);
  await expect(card.locator(".outer-alert__list li").first()).toContainText("着");
});
