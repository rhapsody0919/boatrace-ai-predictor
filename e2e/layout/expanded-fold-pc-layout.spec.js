// /today の畳み（「残り N件」）を PC（2列以上）で開いたとき、そのカードだけ伸びず、隣の高さにそろえて一覧をカードの中で送る
// （2026-12-17 オーナー「PCで折りたたみを開いたら、そのカードだけ伸びてUIUXが悪い」。新人58人で右が 661px→7081px に伸びていた）。
// 当てる所は TodayFold.jsx・TodayFold.css と、OuterAlertSection.css・InCautionDigestSections.css の stretch。375px は今の開き方（伸びる）のまま
import { test, expect } from "../fixtures.js";

test.describe.configure({ timeout: 120_000 });

const DATE = "2026-12-10";
const NOW = new Date(`${DATE}T03:00:00Z`); // JST 12:00
const rid = (v, n) => `${DATE}-${String(v).padStart(2, "0")}-${String(n).padStart(2, "0")}`;
const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
// アラート30件（場1〜12・R1〜3、締切は 12:10 から 5分おき）。5号艇か6号艇の帯を付ける
const ALERTS = Array.from({ length: 30 }, (_, i) => ({ v: 1 + (i % 12), n: 1 + Math.floor(i / 12), t: hhmm(730 + i * 5), band: i % 3 }));
// 新人58人（場13〜22・R1〜6、締切は 12:20 から 8分おき）
const ROOKIE_RUNS = Array.from({ length: 58 }, (_, i) => ({ id: 5100 + i, v: 13 + (i % 10), n: 1 + Math.floor(i / 10), t: hhmm(740 + i * 8) }));
const PRED = ALERTS.map(({ v, n, band }) => ({ race_id: rid(v, n), racer_ids: [1, 2, 3, 4, 5005, 5006], alert5_band: band, alert6_band: null }));
const RACE_ROWS = [...ALERTS, ...ROOKIE_RUNS].map(({ v, n, t }) => ({
  race_id: rid(v, n), venue_code: v, race_number: n, start_time: `${t}:00`, cancellation_status: null,
}));
const ENTRIES = [
  ...ALERTS.flatMap(({ v, n }) => [5, 6].map((b) => ({ race_id: rid(v, n), boat_number: b, player_name: `選手${v}-${b}`, grade: "A1" }))),
  ...ROOKIE_RUNS.map(({ id, v, n }) => ({ race_id: rid(v, n), boat_number: 4, racer_id: id, player_name: `新人${id}`, grade: "B2" })),
];
const ROOKIES = ROOKIE_RUNS.map(({ id, v, n }) => ({
  racer_id: id, first_run_date: "2025-10-03", runs_before: 188, monthly_top3: [{ m: "2026-12", n: 12, top3: 3 }], race_ids: [rid(v, n)],
}));
const DAILY = [{ race_date: "2026-12-09", rookie_monthly_avg: [{ m: "2026-12", n: 500, top3: 70 }] }];

async function serveOuter(page) {
  await page.clock.setFixedTime(NOW);
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/outer_alert_predictions*", (route) => route.fulfill({ json: PRED }));
  await page.route("**/rest/v1/rookie_daily?*", (route) => route.fulfill({ json: ROOKIES }));
  await page.route("**/rest/v1/outer_alert_daily?*", (route) => route.fulfill({ json: DAILY }));
  await page.route("**/rest/v1/races?*", (route) => route.fulfill({ json: RACE_ROWS }));
  await page.route("**/rest/v1/race_entries?*", (route) => route.fulfill({ json: ENTRIES }));
}

const box = (loc) => loc.evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const noXOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

async function openOuter(page) {
  await serveOuter(page);
  await page.goto("/today");
  await expect(page.getByTestId("outer-rookie-today")).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId("outer-alert-today")).toBeVisible();
  return { alert: page.getByTestId("outer-alert-today"), rookie: page.getByTestId("outer-rookie-today") };
}

test("PC: 新人の「残り」を開いても右のカードだけ伸びず、左と同じ高さで一覧を送る。左も開くと両方が送る箱", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 1200, "[画面幅] PC（1200px 以上）の2列だけ");
  const { alert, rookie } = await openOuter(page);
  const closedRookie = (await box(rookie)).h;

  await rookie.locator("summary").click();
  const rookieBox = rookie.locator(".today-fold__box");
  await expect(rookieBox).toBeVisible();
  const a = await box(alert);
  const r = await box(rookie);
  expect(Math.abs(a.h - r.h), "2枚の高さの差").toBeLessThanOrEqual(2);
  expect(r.h, "開いても閉じたときの数倍に伸びない").toBeLessThan(closedRookie + 600);
  expect(await rookieBox.evaluate((e) => e.scrollHeight > e.clientHeight), "送る箱になっている").toBe(true);
  await expect(rookie.locator(".today-fold__hint")).toContainText("下へ送ると、あと");
  await expect(rookieBox).toHaveAttribute("tabindex", "0");
  await expect(rookieBox).toHaveAttribute("role", "region");
  expect(await noXOverflow(page), "横にはみ出さない").toBe(true);

  // 左の「締切前の残り」も開く。両方が最低の高さ（20rem）以上で止まり、高さがそろう
  await alert.locator(".outer-alert__fold summary").first().click();
  const alertBox = alert.locator(".today-fold__box");
  await expect(alertBox).toBeVisible();
  expect(Math.abs((await box(alert)).h - (await box(rookie)).h), "両方開いた後の高さの差").toBeLessThanOrEqual(2);
  for (const b of [alertBox, rookieBox]) {
    expect(await b.evaluate((e) => e.clientHeight), "最低 20rem").toBeGreaterThanOrEqual(320);
    expect(await b.evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(true);
  }
  expect(await noXOverflow(page), "両方開いても横にはみ出さない").toBe(true);

  // 一覧の外の「閉じる」で、送り切らなくても閉じられる
  await rookie.locator(".today-fold__close").click();
  await expect(rookieBox).toBeHidden();
  await expect(rookie.locator("details").first()).not.toHaveAttribute("open", "");
});

test("375px: 開くと今のとおり一覧が伸びる（送る箱にならない）", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) >= 768, "[画面幅] スマホの1列だけ");
  const { rookie } = await openOuter(page);
  await rookie.locator("summary").click();
  await expect(rookie.locator(".outer-rookie__list").nth(1)).toBeVisible();
  await expect(rookie.locator(".today-fold__box")).toHaveCount(0);
  await expect(rookie.locator(".today-fold__close")).toHaveCount(0);
  const h = (await box(rookie)).h;
  expect(h, "55件ぶん伸びる").toBeGreaterThan(3000);
  expect(await noXOverflow(page)).toBe(true);
});

// イン崩れの3列（1280px 以上）。崩れやすい30件・堅め9件の過去日（締切の区別なし、畳みは「残り」）
const RACE = (venue, no, t, pct, level) => ({
  race_id: `2026-11-20-${String(venue).padStart(2, "0")}-${String(no).padStart(2, "0")}`,
  venue_code: venue, race_number: no, start_time: `${t}:00`, pct, n: 12000 + no, level, round: "other",
});
const HIGH = Array.from({ length: 30 }, (_, i) => RACE(1 + (i % 12), 1 + Math.floor(i / 12), hhmm(600 + i * 10), 60, "high"));
const LOW = Array.from({ length: 9 }, (_, i) => RACE(13 + (i % 9), 12, hhmm(900 + i * 10), 30, "low"));

test("PC: イン崩れの「残り」を開いても、その節だけ大きく伸びず、一覧を送る箱にする", async ({ page }) => {
  // 3列は 1280px 以上。組ごとの幅で skip を増やさず、幅をここで 1440 に決めてどの組でも見る
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route("**/rest/v1/morning_digest_days*", (route) =>
    route.fulfill({
      json: {
        digest_date: "2026-11-20", generated_at: "2026-11-20T00:00:00Z", window_days: 362, flying_data_complete: true, suppressed_venues: [],
        notes: { inCaution: { version: 1, through: "2026-11-19", basePct: 45, racesTotal: 39, counted: 39, races: [...HIGH, ...LOW] } },
      },
    }),
  );
  await page.route("**/rest/v1/morning_digest_rows*", (route) => route.fulfill({ json: [] }));
  // 中止と今の締切は録画に頼らず返す（列を足した要求は録画に無く、本番へ素通しして測る途中に届くと行が伸びる）
  await page.route(/\/rest\/v1\/races\?.*cancellation_status/, (route) => route.fulfill({ json: [...HIGH, ...LOW].map(({ race_id, start_time }) => ({ race_id, start_time, cancellation_status: null })) }));
  await page.goto("/today?date=2026-11-20");
  await expect(page.getByTestId("morning-digest-notes")).toBeVisible({ timeout: 30000 });
  const high = page.getByTestId("today-in-caution").locator(".digest-section").filter({ hasText: "「崩れやすい」のレース" });
  await expect(high.locator(".digest-section__count")).toHaveText("30件", { timeout: 30000 });
  const before = (await box(high)).h;
  await high.locator(".today-caution-races__fold summary").click();
  const list = high.locator(".today-fold__box");
  await expect(list).toBeVisible();
  const after = (await box(high)).h;
  expect(after - before, "24件ぶん（約 1,400px）伸びず、送る箱の最低の高さまで").toBeLessThan(700);
  expect(await list.evaluate((e) => e.scrollHeight > e.clientHeight), "送る箱になっている").toBe(true);
  expect(await noXOverflow(page), "横にはみ出さない").toBe(true);
  // 「閉じる」は節の中に収まり、下の断り文に重ならない（ファン評価 P1: 「閉じる」が断り文を隠した）
  const closeBtn = high.locator(".today-fold__close");
  expect((await box(closeBtn)).y + (await box(closeBtn)).h, "「閉じる」は節の下端の内").toBeLessThanOrEqual((await box(high)).y + (await box(high)).h + 1);
  const hint = await box(high.locator(".today-fold__hint"));
  const boxRect = await box(list);
  expect(hint.y, "ヒントは一覧の下").toBeGreaterThanOrEqual(boxRect.y + boxRect.h - 1);
});
