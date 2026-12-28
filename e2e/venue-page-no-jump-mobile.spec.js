import { test, expect } from "./fixtures.js";

// 会場ページ（スマホ幅）が読み込みの途中に跳ねない（layout-shift の合計が小さい）。PC 幅は venue-page-no-jump.spec.js。
// 直す前の原因は2つ（2026-12-28）:
//  (1) 次のレースへ自動で移った後に「AI の1着の見込み」が着き、読み込み中の枠と高さが違って上の全部のカードが伸び縮みする
//  (2) 開催の無い会場で、水面傾向のカードの取得中の枠（約490px）が出てから消える（0.26）
// 見込みの応答は一覧が出るまで止めておく（一覧が見込みを待たないことも同時に見る）。
// CLS の「良」0.1 より小さい目安（根拠なし）。直した後も次の小さい差が残る: 375px の畳んだ水面傾向の見出しが
// 取得後に2行になる（約0.02）、開催の無い会場の今節のモーターの行の高さ（約0.02）
const MAX_SHIFT = 0.05;
const DATE = "2026-09-28";
const VENUE = 5;
const RACES = Array.from({ length: 12 }, (_, i) => i + 1);
const id = (n) => `${DATE}-05-${String(n).padStart(2, "0")}`;
const startOf = (n) => {
  const m = 10 * 60 + 30 + (n - 1) * 30;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

const edgeData = (venueCode) => ({
  generatedAt: `${DATE}T00:00:00Z`,
  updatedAt: `${DATE}T00:00:00Z`,
  races: RACES.map((n) => ({
    raceId: `${DATE}-${String(venueCode).padStart(2, "0")}-${String(n).padStart(2, "0")}`,
    venueCode,
    raceNumber: n,
    startTime: startOf(n),
    entries: [1, 2, 3, 4, 5, 6].map((i) => ({ number: i, name: `テスト選手${i}`, grade: "B1", boatNumber: i, motorNumber: i })),
    predictions: {},
    exhibitionData: [],
    result: n <= 6 ? { rank1: 1, rank2: 2, rank3: 3 } : null,
  })),
});

// 終わった 1R〜6R の結果と直前情報（水面傾向のカードが中身を持って残る形）
const results = RACES.slice(0, 6).map((n) => ({ race_id: id(n), rank1: 1, payout_trio: 1200, winning_technique: "逃げ", race_status: null }));
const conditions = RACES.slice(0, 7).map((n) => ({ race_id: id(n), wind_direction: "西", wind_speed: 2, wave_height: 2, weather_observed_at: `${DATE}T${startOf(n)}:00+09:00` }));

const late = (json) => async (route) => {
  await new Promise((r) => setTimeout(r, 1500));
  return route.fulfill({ json });
};
const WIN = [0.38, 0.21, 0.1, 0.19, 0.07, 0.05];

// 戻り値の release() を呼ぶまで、見込みの応答を返さない
async function openVenue(page, { width, races, picks }) {
  let release;
  const held = new Promise((r) => (release = r));
  await page.addInitScript(() => {
    window.__shift = 0;
    const add = (list) => {
      for (const e of list) if (!e.hadRecentInput) window.__shift += e.value;
    };
    const observer = new PerformanceObserver((list) => add(list.getEntries()));
    observer.observe({ type: "layout-shift", buffered: true });
    // 次の描画まで待ってから、まだ配られていない記録も足して読む
    window.__readShift = () =>
      new Promise((done) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            add(observer.takeRecords());
            done(window.__shift);
          }),
        ),
      );
  });
  await page.setViewportSize({ width, height: 812 });
  await page.clock.setFixedTime(new Date(`${DATE}T14:00:00+09:00`));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  const open = races === VENUE;
  await page.route("**/rest/v1/race_results?**", (route) => route.fulfill({ json: open ? results : [] }));
  await page.route("**/rest/v1/race_conditions?**", late(open ? conditions : []));
  await page.route("**/rest/v1/outer_alert_predictions?**", async (route) => {
    await held;
    return route.fulfill({ json: picks ? RACES.map((n) => ({ race_id: id(n), p_win: WIN })) : [] });
  });
  await page.route("**/rest/v1/races?**", (route) =>
    route.fulfill({ json: open ? RACES.map((n) => ({ race_id: id(n), venue_code: VENUE, race_number: n, start_time: `${startOf(n)}:00`, cancellation_status: null })) : [] }),
  );
  await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edgeData(races) }));
  await page.goto(`/venue/${VENUE}`, { waitUntil: "domcontentloaded" });
  return { release };
}

// 一覧が出て次のレースへ移り、見込みの欄が読み込み中の状態にしてから、見込みを返す
async function landThenRelease(page, release) {
  await expect(page.locator(".race-grid > .race-card")).toHaveCount(12, { timeout: 45000 });
  await expect(page.locator(".venue-picks [aria-busy]")).toHaveCount(12);
  await expect(page.locator(".venue-picks [aria-busy]").first()).toContainText("読み込み中");
  await expect(page.getByTestId("venue-day-water-card")).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  const heights = () => page.locator(".venue-picks").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  const before = await heights();
  release();
  await expect(page.locator(".venue-picks [aria-busy]")).toHaveCount(0);
  return { before, after: await heights() };
}

for (const width of [375, 412, 1440]) {
  test(`見込みが後から着いても欄の高さが変わらない ${width}px`, async ({ page }) => {
    const { release } = await openVenue(page, { width, races: VENUE, picks: true });
    const { before, after } = await landThenRelease(page, release);
    await expect(page.getByTestId("venue-race-picks")).toHaveCount(12);
    expect(after).toEqual(before);
    if (width < 1440) expect(await page.evaluate(() => window.__readShift())).toBeLessThan(MAX_SHIFT);
  });
}

for (const width of [375, 412]) {
  test(`見込みの無い日は、画面の中と上の欄の高さを保つ ${width}px`, async ({ page }) => {
    const { release } = await openVenue(page, { width, races: VENUE, picks: false });
    await landThenRelease(page, release);
    await expect(page.getByTestId("venue-race-picks-none").first()).toContainText("見込みは出ていません");
    expect(await page.evaluate(() => window.__readShift())).toBeLessThan(MAX_SHIFT);
  });

  test(`開催の無い会場が跳ねない ${width}px`, async ({ page }) => {
    await openVenue(page, { width, races: 1, picks: false });
    await expect(page.locator(".venue-race-list-page__empty")).toBeVisible({ timeout: 45000 });
    await expect(page.getByTestId("venue-course-section")).toBeVisible();
    await expect(page.getByTestId("venue-day-water-card-pending-full")).toHaveCount(0);
    expect(await page.evaluate(() => window.__readShift())).toBeLessThan(MAX_SHIFT);
  });
}
