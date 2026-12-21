import { test, expect } from "./fixtures.js";

/**
 * 会場の「この日の水面傾向」の広い幅の割り付けと、「コース別成績と特徴」の脚注の「?」への移動
 * （会場タブの最終確認、オーナー 12/15「水面傾向が右にスペースがある」「コース別成績と特徴で文字が多い」）。
 *
 * - 水面傾向: 1440px では帯は 720px 以内のまま（venue-day-water-strip.spec.js の期待）、数字3つは帯の右の列。375px は今までどおり縦に積む
 * - 特徴: 脚注は母数と期間の1行だけ。順位の断りは「1着率?」、集計の除外と過去の集計の断りは見出しの「?」の中
 * Supabase の REST と Edge API は page.route で差し替える（venue-day-water-card.spec.js と同じ。本番へ繋がない）。
 */
const DATE = "2026-09-28";
const VENUE = 24;
const id = (n) => `${DATE}-${VENUE}-${String(n).padStart(2, "0")}`;
const edge = () => ({
  generatedAt: `${DATE}T00:00:00Z`,
  updatedAt: `${DATE}T00:00:00Z`,
  races: Array.from({ length: 12 }, (_, i) => i + 1).map((n) => ({
    raceId: id(n), venueCode: VENUE, raceNumber: n, startTime: `${10 + Math.floor(n / 2)}:00`,
    entries: [1, 2, 3, 4, 5, 6].map((i) => ({ number: i, name: `テスト選手${i}`, grade: "B1", boatNumber: i, motorNumber: i })),
    predictions: {}, exhibitionData: [], result: null,
  })),
});
const RESULTS = [[1, 1, "逃げ", 1200], [2, 1, "抜き", 2400], [3, 3, "まくり", 15600]].map(([n, rank1, technique, payout]) => ({
  race_id: id(n), rank1, payout_trio: payout, winning_technique: technique, race_status: null,
  actual_course_1: null, actual_course_2: null, actual_course_3: null, actual_course_4: null, actual_course_5: null, actual_course_6: null,
}));
const CONDITIONS = [1, 2, 3].map((n) => ({
  race_id: id(n), wind_direction: "東", wind_speed: n, wave_height: 1, weather_observed_at: `${DATE}T1${n}:00:00+09:00`,
}));

async function open(page) {
  await page.clock.setFixedTime(new Date(`${DATE}T09:00:00+09:00`));
  await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edge() }));
  await page.route("**/rest/v1/races?**", (route) => route.fulfill({ json: Array.from({ length: 12 }, (_, i) => ({ race_id: id(i + 1) })) }));
  await page.route("**/rest/v1/race_results?**", (route) => route.fulfill({ json: RESULTS }));
  await page.route("**/rest/v1/race_conditions?**", (route) => route.fulfill({ json: CONDITIONS }));
  await page.goto(`/venue/${VENUE}`);
  await expect(page.getByTestId("venue-day-water-tiles")).toBeVisible({ timeout: 20000 });
}

const boxes = (page) =>
  page.evaluate(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect();
    const strip = r('[data-testid="venue-day-water-strip"]');
    const tiles = r('[data-testid="venue-day-water-tiles"]');
    return { stripLeft: strip.left, stripRight: strip.right, stripWidth: strip.width, tilesLeft: tiles.left, tilesTop: tiles.top, stripBottom: strip.bottom };
  });

test("1440px: 帯は720px以内のまま、数字3つは帯の右の列", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  const b = await boxes(page);
  expect(b.stripWidth).toBeLessThanOrEqual(720);
  expect(b.tilesLeft).toBeGreaterThanOrEqual(b.stripRight);
});

test("375px: 帯の下に数字3つを縦に積む", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await open(page);
  const b = await boxes(page);
  expect(b.tilesTop).toBeGreaterThanOrEqual(b.stripBottom);
  expect(b.tilesLeft).toBeLessThan(b.stripRight);
});

test("特徴カードの脚注は1行で、順位と2〜6コースの断りは見出しの「?」の中", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  const card = page.getByTestId("venue-course-section");
  await expect(card.locator(".venue-characteristics-footnote")).not.toContainText("偶然の幅");
  const lines = await card.locator(".venue-characteristics-footnote").evaluate((el) => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
  expect(lines).toBeLessThan(1.6);
  await card.locator("h2 .term-hint__button").click();
  await expect(page.locator(".term-hint__popover")).toContainText("過去の集計で、今後の結果を示すものではありません");
  // 順位の断りは順位の表の「1着率?」の中
  await page.keyboard.press("Escape");
  await card.locator("thead .term-hint__button").first().click();
  await expect(page.locator(".term-hint__popover")).toContainText("前後数位は偶然の幅で入れ替わりえます");
});
