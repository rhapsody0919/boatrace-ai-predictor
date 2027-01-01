import { test, expect } from "./fixtures.js";
import { picksOfDay } from "../src/pure/aiTabPicks.js";
import { TRIFECTA_ORDER } from "../src/pure/outerAlertTrifecta.js";

/**
 * /ai-prediction の「今日のアラート」と「昨日のアラートの結果」（案B、オーナー 12/16）。
 *   - 今日: これから走る行を締切の近い順に3件（無い日は直近に終わった3件）。締切の後の行だけ着、前の行は事前の割合。欠場・中止のレースは外し、外した件数を書く
 *   - 昨日: 全件を1件ずつ（入らなかった行も同じ高さ）。確定した件数のうち艇ごとの「n件中m件」
 *   - 各行は /race/<id> の結果・AI予想タブへ。今日の一覧から /today へ辿れる。断りは今日の節に出る
 * 表はまだ空なので、DB に依存しないよう outer_alert_predictions と races 等を差し替える。時計は JST 12:00 に固定する。
 */

test.describe.configure({ timeout: 120_000 });

const TODAY = "2026-12-10";
const YESTERDAY = "2026-12-09";
const NOW = new Date(`${TODAY}T03:00:00Z`); // JST 12:00
const rid = (date, venue, no) => `${date}-${String(venue).padStart(2, "0")}-${String(no).padStart(2, "0")}`;
// [日, 場, R, 締切, 5号艇の区分, 6号艇の区分, 中止]
const RACES = [
  [TODAY, 2, 1, "10:40", 2, null, false], // 締切の後・確定（5号艇 2着）
  [TODAY, 3, 5, "12:14", 1, 2, false], // 同じレースで両方
  [TODAY, 5, 4, "12:41", 0, null, false],
  [TODAY, 9, 3, "14:30", 1, null, true], // 中止
  [YESTERDAY, 2, 1, "10:40", 2, null, false], // 5号艇 2着 → 3着以内
  [YESTERDAY, 3, 2, "11:20", 1, 0, false], // 5号艇 5着・6号艇 1着
  [YESTERDAY, 4, 3, "12:00", null, 1, false], // 6号艇 4着 → 3着以内でない
];
const predsOf = (date, venues = null) =>
  RACES.filter((r) => r[0] === date && (venues === null || venues.includes(r[1]))).map(([d, v, n, , a5, a6]) => ({
    race_id: rid(d, v, n),
    racer_ids: [1, 2, 3, 4, 5005, 5006],
    alert5_band: a5,
    alert6_band: a6,
  }));
const RACE_ROWS = RACES.map(([d, v, n, t, , , cancelled]) => ({
  race_id: rid(d, v, n),
  venue_code: v,
  race_number: n,
  start_time: `${t}:00`,
  cancellation_status: cancelled ? "confirmed" : null,
}));
const result = (id, order) => ({ race_id: id, ...Object.fromEntries(order.map((b, i) => [`rank${i + 1}`, b])) });
const RESULTS = [
  result(rid(TODAY, 2, 1), [1, 5, 3, 2, 4, 6]),
  result(rid(TODAY, 3, 5), [1, 2, 3, 5, 4, 6]),
  result(rid(YESTERDAY, 2, 1), [1, 5, 3, 2, 4, 6]),
  result(rid(YESTERDAY, 3, 2), [6, 1, 2, 3, 5, 4]),
  result(rid(YESTERDAY, 4, 3), [1, 2, 3, 6, 4, 5]),
];
const ENTRIES = RACES.flatMap(([d, v, n]) =>
  [5, 6].map((b) => ({ race_id: rid(d, v, n), boat_number: b, player_name: `選手${v}-${b}`, grade: "B1" })),
);

// 朝のジョブが書く昨日の要約。着と除外の印はこれをそのまま使う（返還の艇がいる 5R は excluded で外す）
const DAILY = [
  {
    race_date: YESTERDAY,
    boats: {},
    alerts: [
      { race_id: rid(YESTERDAY, 2, 1), boat: 5, band: 2, pos: 2, excluded: false },
      { race_id: rid(YESTERDAY, 3, 2), boat: 5, band: 1, pos: 5, excluded: false },
      { race_id: rid(YESTERDAY, 3, 2), boat: 6, band: 0, pos: 1, excluded: false },
      { race_id: rid(YESTERDAY, 4, 3), boat: 6, band: 1, pos: 4, excluded: false },
      { race_id: rid(YESTERDAY, 8, 5), boat: 5, band: 0, pos: null, excluded: true },
    ],
  },
];

async function serve(page, { failToday = false, now = NOW, todayVenues = null } = {}) {
  await page.clock.setFixedTime(now);
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/outer_alert_predictions*", (route) => {
    const url = route.request().url();
    if (failToday && url.includes(`eq.${TODAY}`)) return route.fulfill({ status: 500, json: { message: "boom" } });
    return route.fulfill({ json: url.includes(`eq.${YESTERDAY}`) ? predsOf(YESTERDAY) : predsOf(TODAY, todayVenues) });
  });
  await page.route("**/rest/v1/outer_alert_daily*", (route) => route.fulfill({ json: DAILY }));
  await page.route("**/rest/v1/races?*", (route) => route.fulfill({ json: RACE_ROWS }));
  await page.route("**/rest/v1/race_results?*", (route) => route.fulfill({ json: RESULTS }));
  await page.route("**/rest/v1/race_entries?*", (route) => route.fulfill({ json: ENTRIES }));
}

test("今日のアラート: これから走る行を締切の近い順に3件、全件は /today へ、欠場・中止の件数と断り", async ({ page }) => {
  await serve(page);
  await page.goto("/ai-prediction");
  const today = page.getByTestId("ai-pred-today");
  await expect(today.getByTestId("ai-pred-today-list")).toBeVisible({ timeout: 30000 });
  const rows = today.locator("li");
  // 中止（9場）を外して4件（10:40 5号艇、12:14 5号艇と6号艇、12:41 5号艇）。12:00 の時点で走る前の3件を締切の近い順に出す
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("12:14");
  await expect(rows.nth(0)).toContainText("過去のアラートの3着以内（見込みが同程度）"); // 締切の前は事前の割合、着は付けない
  await expect(rows.nth(2)).toContainText("12:41");
  await expect(today).not.toContainText("10:40"); // 終わった行は短い一覧に出さない（全件は /today）
  await expect(rows.nth(0).locator("a")).toHaveAttribute("href", `/race/${rid(TODAY, 3, 5)}?tab=aiPrediction`);
  await expect(today).toContainText("締切の近い3件（全4件）");
  await expect(today).toContainText("中止のレースのアラート 1件（一覧と件数から除く）");
  await expect(today).not.toContainText("欠場で外した");
  await expect(today).not.toContainText("確定"); // 今日の途中の合計率（確定n件中m件）は出さない
  await expect(today).toContainText("アラートは買い目ではありません。");
  await expect(today).toContainText("結果を保証するものではありません");
  await expect(today.getByRole("link", { name: /全4件の一覧/ })).toHaveAttribute("href", "/today#outer-alert");
});

test("今日のアラート: 欠場で外した艇は場・R・艇と件数で断り、中止の件数と分ける", async ({ page }) => {
  await serve(page);
  await page.route("**/rest/v1/exhibition_data*", (route) =>
    route.fulfill({ json: [{ race_id: rid(TODAY, 5, 4), boat_number: 5, is_absent: true }] }),
  );
  await page.goto("/ai-prediction");
  const today = page.getByTestId("ai-pred-today");
  await expect(today).toContainText("欠場で外したアラート 1件（多摩川4R 5号艇）", { timeout: 30000 });
  await expect(today).toContainText("中止のレースのアラート 1件（一覧と件数から除く）");
  await expect(today).toContainText("締切の近い2件（全3件）");
});

test("今日のアラート: 走る前の行が無い日は直近に終わった3件を出し、着を付ける", async ({ page }) => {
  await serve(page, { now: new Date(`${TODAY}T06:00:00Z`) }); // JST 15:00
  await page.goto("/ai-prediction");
  const today = page.getByTestId("ai-pred-today");
  await expect(today.getByTestId("ai-pred-today-list")).toBeVisible({ timeout: 30000 });
  const rows = today.locator("li");
  await expect(rows).toHaveCount(3);
  await expect(today).toContainText("締切を過ぎた直近3件（全4件）");
  await expect(rows.nth(0)).toContainText("12:14");
  await expect(rows.nth(0)).toContainText("4着"); // 5号艇 4着（3着以内でない）
  await expect(rows.nth(0)).not.toContainText("✓");
  await expect(rows.nth(1)).toContainText("6着");
});

test("今日のアラート: 締切の後の行は着と ✓ を付け、結果タブへ辿れる", async ({ page }) => {
  await serve(page, { now: new Date(`${TODAY}T06:00:00Z`), todayVenues: [2] }); // JST 15:00、10:40 の1件だけ
  await page.goto("/ai-prediction");
  const today = page.getByTestId("ai-pred-today");
  await expect(today.getByTestId("ai-pred-today-list")).toBeVisible({ timeout: 30000 });
  const rows = today.locator("li");
  await expect(rows).toHaveCount(1);
  await expect(rows.nth(0)).toContainText("10:40");
  await expect(rows.nth(0)).toContainText("2着");
  await expect(rows.nth(0)).toContainText("✓"); // 3着以内は形（✓）でも分かる
  await expect(rows.nth(0).locator("a")).toHaveAttribute("href", `/race/${rid(TODAY, 2, 1)}?tab=result`);
});

test("昨日のアラートの結果: 全件を1件ずつ、艇ごとの n件中m件、入らなかった行も同じ高さ", async ({ page }) => {
  await serve(page);
  await page.goto("/ai-prediction");
  const yday = page.getByTestId("ai-pred-yesterday");
  await expect(yday.getByTestId("ai-pred-yesterday-list")).toBeVisible({ timeout: 30000 });
  const rows = yday.locator("li");
  await expect(rows).toHaveCount(4); // 5号艇 2件・6号艇 2件
  await expect(yday).toContainText("12月9日の4件");
  await expect(yday).toContainText("結果を数えないレースのアラート 1件"); // 返還などで集計が外した行（excluded）は分母に入れず件数を書く
  await expect(yday).toContainText("5号艇は2件中1件、6号艇は2件中1件が3着以内");
  const miss = rows.filter({ hasText: "5着" }).first();
  const hit = rows.filter({ hasText: "2着" }).first();
  expect((await miss.boundingBox()).height).toBeCloseTo((await hit.boundingBox()).height, 0);
  await expect(rows.filter({ hasText: "5着" }).first()).not.toContainText("✓");
});

test("取得に失敗した今日の節は「アラートなし」にせず失敗を出し、昨日は出る", async ({ page }) => {
  await serve(page, { failToday: true });
  await page.goto("/ai-prediction");
  await expect(page.getByTestId("ai-pred-today")).toContainText("今日のアラートを読み込めませんでした", { timeout: 30000 });
  await expect(page.getByTestId("ai-pred-today")).not.toContainText("アラートのレースがありません");
  await expect(page.getByTestId("ai-pred-yesterday").locator("li").first()).toBeVisible();
});

// 昨日のまとめ（AI予想タブの本命の1着・同じ日の1号艇の1着。「つまり」の文は出さない、オーナー 12/20）。picks が無い日は出さない
const PRED = {
  p_win: [0.4, 0.2, 0.1, 0.1, 0.1, 0.1],
  p_top2: [0.5, 0.4, 0.3, 0.3, 0.3, 0.3],
  p_top3: [0.6, 0.5, 0.5, 0.4, 0.4, 0.4],
  p_trifecta: TRIFECTA_ORDER.map(() => 1 / 120),
  model_version: "m1",
};
const picksOf = (races) => picksOfDay(Array.from({ length: races }, () => ({ finishOrder: [1, 2, 3, 4, 5, 6], prediction: PRED })));

test("昨日のまとめ: 本命の1着の件数・1号艇との比べ。「つまり」の文は出さない", async ({ page }) => {
  await serve(page);
  await page.route("**/rest/v1/outer_alert_daily*", (route) => route.fulfill({ json: [{ ...DAILY[0], picks: picksOf(60) }] }));
  await page.goto("/ai-prediction");
  const sum = page.getByTestId("ai-pred-yesterday").getByTestId("ai-pred-yesterday-picks");
  await expect(sum).toContainText("60レース中60回（100%）", { timeout: 30000 });
  await expect(sum).toContainText("アラートの有無によらず");
  await expect(sum).toContainText("同じ日に1号艇が1着: 同じ60レース中60回");
  await expect(page.getByTestId("ai-pred-yesterday")).not.toContainText("つまり");
});

test("昨日のまとめ: picks が無い日は出さず、一覧は出る", async ({ page }) => {
  await serve(page);
  await page.goto("/ai-prediction");
  await expect(page.getByTestId("ai-pred-yesterday").locator("li").first()).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId("ai-pred-yesterday-picks")).toHaveCount(0);
});

test("昨日のまとめ: アラートが0件の日も、全レースのまとめは出る（0回は「0%」）", async ({ page }) => {
  await serve(page);
  const zero = picksOfDay(Array.from({ length: 40 }, () => ({ finishOrder: [2, 1, 3, 4, 5, 6], prediction: PRED })));
  await page.route("**/rest/v1/outer_alert_daily*", (route) => route.fulfill({ json: [{ ...DAILY[0], alerts: [], picks: zero }] }));
  await page.route("**/rest/v1/outer_alert_predictions*", (route) => route.fulfill({ json: [] }));
  await page.goto("/ai-prediction");
  const yday = page.getByTestId("ai-pred-yesterday");
  await expect(yday).toContainText("昨日はアラートのレースがありませんでした", { timeout: 30000 });
  await expect(yday.getByTestId("ai-pred-yesterday-picks")).toContainText("40レース中0回（0%）");
});
