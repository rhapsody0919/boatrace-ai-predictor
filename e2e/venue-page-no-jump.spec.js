import { test, expect } from "./fixtures.js";

// 会場ページ（PC 幅）で、読み込みの途中に出走表の一覧・ヘッダーが跳ねない（layout-shift の合計が小さい）。
// 直す前は 1280/1440/1920px で 0.12/0.17/0.14（2026-12-12 の測り直し D3）。原因は2つ:
//  (1) 1440px 以上は、読み終わってから左の面のある幅（ヘッダー・本文とも最大 1472px）に広がり、ヘッダーと見出しが横へ動く
//  (2) 「この日の水面傾向」のカードの取得中は 768px 以上で高さを取らず、着いた後に出走表の一覧を押し下げる
// 水面（race_conditions）が取れて今の段・帯・数字が出る普通のカードで終わる形にし、その取得だけを 1.5秒遅らせて (2) を確実に見る。
// 全てのレースが終わった本日の形（カードが一覧の上に開いて出る）。CLS の「良」の上限 0.1 より小さい目安（根拠なし）
const MAX_SHIFT = 0.02;
const DATE = "2026-09-28";
const VENUE = 24;
const id = (n) => `${DATE}-${VENUE}-${String(n).padStart(2, "0")}`;
const RACES = Array.from({ length: 12 }, (_, i) => i + 1);

const edgeData = () => ({
  generatedAt: `${DATE}T00:00:00Z`,
  updatedAt: `${DATE}T00:00:00Z`,
  races: RACES.map((n) => ({
    raceId: id(n),
    venueCode: VENUE,
    raceNumber: n,
    startTime: `${10 + Math.floor(n / 2)}:${n % 2 ? "30" : "00"}`,
    entries: [1, 2, 3, 4, 5, 6].map((i) => ({ number: i, name: `テスト選手${i}`, grade: "B1", boatNumber: i, motorNumber: i })),
    predictions: {},
    exhibitionData: [],
    result: null,
  })),
});

const results = RACES.slice(0, 8).map((n) => ({
  race_id: id(n), rank1: n % 2 ? 1 : 2, payout_trio: 1200 * n, winning_technique: n % 2 ? "逃げ" : "差し", race_status: null,
  actual_course_1: null, actual_course_2: null, actual_course_3: null, actual_course_4: null, actual_course_5: null, actual_course_6: null,
}));
const conditions = RACES.slice(0, 9).map((n) => ({
  race_id: id(n), wind_direction: "西", wind_speed: 2, wave_height: 2, weather_observed_at: `${DATE}T${String(10 + Math.floor(n / 2)).padStart(2, "0")}:20:00+09:00`,
}));

for (const width of [1280, 1440, 1920]) {
  test(`会場ページが読み込みの途中に跳ねない ${width}px`, async ({ page }) => {
    await page.addInitScript(() => {
      window.__shift = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) if (!e.hadRecentInput) window.__shift += e.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.clock.setFixedTime(new Date(`${DATE}T23:30:00+09:00`));
    await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edgeData() }));
    await page.route("**/rest/v1/races?**", (route) => route.fulfill({ json: RACES.map((n) => ({ race_id: id(n) })) }));
    await page.route("**/rest/v1/race_results?**", (route) => route.fulfill({ json: results }));
    await page.route("**/rest/v1/race_conditions?**", async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      return route.fulfill({ json: conditions });
    });
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/venue/${VENUE}`, { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("venue-day-water-now")).toBeVisible({ timeout: 45000 });
    await page.waitForTimeout(1500);
    const shift = await page.evaluate(() => window.__shift);
    console.log(`layout-shift の合計 ${width}px: ${shift.toFixed(4)}`);
    expect(shift).toBeLessThan(MAX_SHIFT);
  });
}
