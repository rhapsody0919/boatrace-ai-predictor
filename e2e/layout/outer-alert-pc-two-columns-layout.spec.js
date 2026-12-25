// PC（1200px 以上）のトップと /today で、「外枠が絡みやすいレース」と「今日走る新人」を横に2枚並べ、トップのカードの下に
// 画面1枚ぶんの場所取りの空きを残さず、読み込みで会場の一覧をずらさない（2026-12-13 の公開の後、1440px で一覧の右に約 450px、
// トップの夜にカードの下へ画面1枚ぶんの空きが出た）。表の行は日で変わるので REST を差し替える
import { viewportSkipReason } from "../viewport-skip.js";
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

const box = (loc) => loc.evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });

async function expectTwoColumns(page) {
  const section = page.locator("#outer-alert");
  await expect(page.getByTestId("outer-rookie-today")).toBeVisible({ timeout: 30000 });
  const s = await box(section);
  const a = await box(page.getByTestId("outer-alert-today"));
  const r = await box(page.getByTestId("outer-rookie-today"));
  expect(Math.abs(a.y - r.y), "2枚の上端がそろう").toBeLessThan(2);
  expect(r.x, "新人は外枠の右").toBeGreaterThan(a.x + a.w);
  expect(a.w, "1枚は節の幅の半分ほど").toBeLessThan(s.w * 0.55);
  expect(r.x + r.w, "右の端は節の中").toBeLessThanOrEqual(s.x + s.w + 1);
  // 場所取りの空きを残さない: 節の高さは高い方のカードと同じ（トップも会場の一覧の下に置き、場所取りをしない）
  // 2枚の下の断り書き（2列をまたぐ1つ）までが中身。その下に空きを残さない
  const disc = page.getByTestId("outer-alert-disc");
  const bottom = Math.max(a.y + a.h, r.y + r.h, (await disc.count()) ? await box(disc).then((d) => d.y + d.h) : 0);
  expect(s.h, "カードと断り書きの下に空きを残さない").toBeLessThan(bottom - s.y + 2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "横にはみ出さない").toBe(true);
}

for (const url of ["/", "/today"]) {
  for (const empty of [false, true]) {
    test(`PC の ${url} は2枚を横に並べ、下に空きを残さない（${empty ? "0件の日" : "件のある日"}）`, async ({ page }) => {
      test.skip((page.viewportSize()?.width ?? 0) < 1200, viewportSkipReason("PC（1200px 以上）の並びを見る"));
      await serve(page, { empty });
      await page.goto(url);
      await expectTwoColumns(page);
    });
  }
}

test("PC のトップは、2枚が後から着いても会場の一覧をずらさない（1280×800 と今の幅）", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 1200, viewportSkipReason("PC（1200px 以上）の CLS を見る"));
  // 1280×800 は PC の幅の下の端で、縦も短い。今の幅（1440・1920）と両方で見る
  for (const size of [{ width: 1280, height: 800 }, page.viewportSize()]) {
    await page.setViewportSize(size);
    await serve(page, { empty: true, delayMs: 800 });
    await page.addInitScript(() => {
      window.__shifts = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          if (e.hadRecentInput) continue;
          const moved = (e.sources ?? []).map((x) => `${x.node?.className ?? "?"} ${Math.round(x.previousRect.y)}->${Math.round(x.currentRect.y)}`);
          window.__shifts.push({ at: e.startTime, value: e.value, moved });
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".home-caution-entry")).toBeVisible({ timeout: 25000 });
    // 会場の一覧は最初の画面に在り（2枚はその下、オーナー 2026-12-25 の案A）、2枚が着いても見出しも一覧も動かない
    const title = page.locator(".home-today-board > .home-venue-grid-title");
    const grid = page.locator(".home-today-board > .venue-grid");
    await expect(page.getByTestId("outer-rookie-today")).toHaveCount(0);
    const before = { title: await box(title), grid: await box(grid) };
    // 2枚が着くことの影響だけを数える（それより前の右の列の読み込みの動きは、ここでは見ない）
    const arrivedFrom = await page.evaluate(() => performance.now());
    expect(before.title.y, `${size.width}px: 一覧の見出しは最初の画面の中`).toBeLessThan(size.height);
    await expect(page.getByTestId("outer-rookie-today")).toBeVisible({ timeout: 30000 });
    await page.waitForTimeout(1000);
    const after = { title: await box(title), grid: await box(grid) };
    for (const k of ["title", "grid"]) {
      expect(Math.abs(after[k].y - before[k].y), `${size.width}px: ${k} は縦に動かない`).toBeLessThan(1);
      expect(Math.abs(after[k].h - before[k].h), `${size.width}px: ${k} の高さは変わらない`).toBeLessThan(1);
    }
    expect((await box(page.locator("#outer-alert"))).y, `${size.width}px: 2枚は会場の一覧の下`).toBeGreaterThanOrEqual(after.grid.y + after.grid.h);
    // CLS の「良」の上限 0.1 より小さい目安（根拠なし。home-outer-alert-order-cls と同じ）
    const shifts = await page.evaluate(() => window.__shifts);
    console.log(`${size.width}px の layout-shift: ${JSON.stringify(shifts)}`);
    const late = shifts.filter((e) => e.at >= arrivedFrom);
    expect(late.reduce((sum, e) => sum + e.value, 0), `${size.width}px: 2枚が着いた後の layout-shift ${JSON.stringify(late)}`).toBeLessThan(0.02);
  }
});
