// トップの AI予想の節は、スマホ（1199px 以下）で外枠・新人のカードの中身を畳み、AI予想を2件にする（オーナー 2026-12-25、案A）。
// 畳んでも中身とリンクは DOM に在り、「今日のデータ」への入口と断りは見える。「閉じる」で位置が飛ばない。PC は畳まない
import { test, expect } from "../fixtures.js";

test.describe.configure({ timeout: 120_000 });

const DATE = "2026-12-10";
const NOW = new Date(`${DATE}T03:00:00Z`); // JST 12:00
const rid = (v, n) => `${DATE}-${String(v).padStart(2, "0")}-${String(n).padStart(2, "0")}`;
// [場, R, 締切, 5号艇の帯, 6号艇の帯]
const RACES = [
  [2, 1, "10:40", 2, null],
  [3, 5, "12:14", 1, 2],
  [5, 4, "12:41", 0, null],
  [6, 7, "13:08", null, 1],
  [7, 2, "13:30", 2, null],
];
// [登番, 場, R, 締切, 艇]
const RUNS = [
  [5101, 3, 4, "12:14", 3],
  [5102, 4, 4, "12:55", 4],
  [5103, 5, 8, "13:58", 6],
];
const PRED = RACES.map(([v, n, , a5, a6]) => ({ race_id: rid(v, n), racer_ids: [1, 2, 3, 4, 5005, 5006], alert5_band: a5, alert6_band: a6 }));
const RACE_ROWS = [...RACES, ...RUNS.map(([, v, n, t]) => [v, n, t])].map(([v, n, t]) => ({
  race_id: rid(v, n),
  venue_code: v,
  race_number: n,
  start_time: `${t}:00`,
  cancellation_status: null,
}));
const ENTRIES = [
  ...RACES.flatMap(([v, n]) => [5, 6].map((b) => ({ race_id: rid(v, n), boat_number: b, player_name: `選手${v}-${b}`, grade: "A1" }))),
  ...RUNS.map(([id, v, n, , b]) => ({ race_id: rid(v, n), boat_number: b, racer_id: id, player_name: `新人${id}`, grade: "B2" })),
];
const ROOKIES = RUNS.map(([id, v, n]) => ({
  racer_id: id,
  first_run_date: "2025-10-03",
  runs_before: 188,
  monthly_top3: [{ m: "2026-12", n: 12, top3: 3 }],
  race_ids: [rid(v, n)],
}));
const DAILY = [{ race_date: "2026-12-09", rookie_monthly_avg: [{ m: "2026-12", n: 500, top3: 70 }] }];

// 今日のレース（/api/races/today と、失敗したときの RPC get_today_races）。時計は DATE の昼に固定するのに、録画の応答は
// 撮った日の日付で、まもなく締切の節が前日の応答とみなして空になる。節の高さが一覧の位置に響くので、DATE の行で差し替える
const TODAY_VENUES = [...new Set([...RACES, ...RUNS.map(([, v, n, t]) => [v, n, t])].map(([v]) => v))].map((v) => ({
  place_cd: v,
  races: [...RACES, ...RUNS.map(([, vv, n, t]) => [vv, n, t])]
    .filter(([vv]) => vv === v)
    .map(([, n, t]) => ({ id: rid(v, n), date: DATE, placeCd: v, raceNo: n, startTime: t, racers: [] })),
}));
const TODAY_RACES = { success: true, data: TODAY_VENUES };

async function serve(page, { empty = false, delayMs = 0 } = {}) {
  await page.clock.setFixedTime(NOW);
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/rpc/get_today_races*", (route) => route.fulfill({ json: TODAY_RACES }));
  await page.route("**/api/races/today*", (route) => route.fulfill({ json: TODAY_RACES }));
  await page.route("**/rest/v1/outer_alert_predictions*", async (route) => {
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    await route.fulfill({ json: empty ? [] : PRED });
  });
  await page.route("**/rest/v1/rookie_daily?*", (route) => route.fulfill({ json: empty ? [] : ROOKIES }));
  await page.route("**/rest/v1/outer_alert_daily?*", (route) => route.fulfill({ json: DAILY }));
  await page.route("**/rest/v1/races?*", (route) => route.fulfill({ json: RACE_ROWS }));
  await page.route("**/rest/v1/race_entries?*", (route) => route.fulfill({ json: ENTRIES }));
}

const AI = RACES.map(([v, n]) => ({ race_id: rid(v, n), racer_ids: [1, 2, 3, 4, 5, 6], p_win: [0.5, 0.15, 0.13, 0.11, 0.07, 0.04], alert5_band: 1, alert6_band: null }));

test("トップの AI予想の節は、スマホは畳んでも中身が DOM に在り、PC は畳まない", async ({ page }) => {
  await serve(page);
  await page.route("**/rest/v1/outer_alert_predictions*", (route) => route.fulfill({ json: AI }));
  await page.goto("/");
  const alert = page.getByTestId("outer-alert-today");
  const rookie = page.getByTestId("outer-rookie-today");
  await expect(rookie.locator("li").first()).toBeAttached({ timeout: 30000 });
  await expect(alert.locator(".outer-alert__list li").first()).toBeAttached({ timeout: 30000 });
  const rows = page.getByTestId("ai-picks").locator("li");
  await expect(rows).toHaveCount(3); // 見せる件数が違っても DOM のレースのリンクは同じ
  const mobile = page.viewportSize().width < 1200;
  await expect(rows.filter({ visible: true })).toHaveCount(mobile ? 2 : 3);
  for (const card of [alert, rookie]) {
    await expect(card.getByRole("link", { name: /今日のデータ/ })).toBeVisible();
    await expect(card.locator("li a").first()).toBeVisible({ visible: !mobile });
    await expect(card.locator(".outer-alert__toggle")).toHaveCount(mobile ? 1 : 0);
  }
  await expect(alert.getByText("舟券の買い目ではありません")).toBeVisible();
  await expect(page.getByTestId("outer-alert-disc")).toBeVisible();
  await expect(page.getByTestId("ai-picks-disc")).toBeVisible();
  if (!mobile) return;
  for (const card of [alert, rookie]) {
    await expect(card.locator(".outer-alert__next"), "閉じた間の次の1件はレースへ行ける").toHaveAttribute("href", /\/race\//);
    const toggle = card.locator(".outer-alert__toggle");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(card.locator("li a").first()).toBeVisible();
    await toggle.evaluate((e) => e.scrollIntoView({ block: "center" }));
    // 「押した位置」は click の時点で取る。ヘッダーが縮んでいる間はボタンが動き、click() が待って自分でスクロールし直すので、
    // 前もって測った位置とは別の所を押すことがある（差361px で揺れた、2026-12-26）
    await toggle.evaluate((e) => e.addEventListener("click", () => { e.dataset.pressedY = String(e.getBoundingClientRect().y); }, { capture: true, once: true }));
    await toggle.click();
    await expect(card.locator("li a").first()).toBeHidden();
    const before = Number(await toggle.getAttribute("data-pressed-y"));
    expect(Math.abs((await toggle.boundingBox()).y - before), "閉じてもボタンは押した位置").toBeLessThan(2);
  }
});
