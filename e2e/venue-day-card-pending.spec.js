// 会場ページの「この日の水面傾向」の取得が遅れても、着いた後に次のレースの目印が下へずれない（読み込み中も畳んだ見出しの形で場所を取る）。
// CI の負荷でカードが遅れると、venue-meet-band-landing.spec.js:83 が 74px のずれで落ちていた（2026-12-07）
import { test, expect } from "./fixtures.js";

// 見本のレース（1R 10:30〜12R 16:00、14:00 に開くと次は 8R）と節は venue-meet-band-landing.spec.js と同じ

const DATE = "2026-09-28";
const VENUE = 13;
const startOf = (n) => {
  const m = 10 * 60 + 30 + (n - 1) * 30;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

const edgeData = () => ({
  generatedAt: `${DATE}T00:00:00Z`,
  updatedAt: `${DATE}T00:00:00Z`,
  races: Array.from({ length: 12 }, (_, i) => i + 1).map((n) => ({
    raceId: `${DATE}-${VENUE}-${String(n).padStart(2, "0")}`,
    venueCode: VENUE,
    raceNumber: n,
    startTime: startOf(n),
    raceGrade: "SG",
    raceTitle: "第７３回ボートレースダービー",
    entries: [],
    predictions: {},
    exhibitionData: [],
    result: null,
  })),
});

const SERIES = [
  {
    venue_code: VENUE,
    start_date: "2026-09-25",
    end_date: "2026-09-30",
    total_days: 6,
    class_code: "SG",
    kind: "sg",
    title: null,
    grade: "SG",
  },
];


test("375px の昼: この日の水面傾向の取得が遅れても、カードが出た後に次のレースの目印が下へずれない", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(() => {
    try {
      window.localStorage.clear();
    } catch {
      // 保存できない環境では何もしない
    }
  });
  await page.clock.setFixedTime(new Date(`${DATE}T14:00:00+09:00`));
  await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edgeData() }));
  await page.route("**/rest/v1/race_series*", (route) => route.fulfill({ json: SERIES }));
  // この日の水面傾向の直前情報（races）を遅らせ、カードを目印より後に出す
  await page.route(/\/rest\/v1\/races\?/, async (route) => {
    await new Promise((r) => setTimeout(r, 2500));
    await route.fallback();
  });
  await page.goto(`/venue/${VENUE}`, { waitUntil: "domcontentloaded" });
  const marker = page.getByTestId("venue-next-race-marker");
  await expect(marker).toBeVisible({ timeout: 20000 });
  // 取得中は畳んだ見出しの形で場所を取っている
  await expect(page.getByTestId("venue-day-water-card-pending")).toBeVisible();
  await page.waitForTimeout(500);
  const topOf = () => marker.evaluate((el) => el.getBoundingClientRect().top);
  const before = await topOf();
  await expect(page.getByTestId("venue-day-water-card")).toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId("venue-day-water-card-pending")).toHaveCount(0);
  expect(Math.abs((await topOf()) - before), "カードが出た後の目印のずれ").toBeLessThanOrEqual(2);
});
