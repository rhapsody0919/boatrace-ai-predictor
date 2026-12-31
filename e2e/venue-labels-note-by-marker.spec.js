import { test, expect } from "./fixtures.js";

/**
 * 会場ページを昼に開くと次のレースへ送られ、一覧の頭は画面の上に隠れる。その間は「札は締切の約60分前から出る」を
 * 「次の締切」の目印のすぐ下に置き、着いた1画面に入れる。一覧の頭と二重に出さず、開いた後に位置を動かさない。
 * レースは 1R 10:30〜12R 16:00（30分おき）、14:10 に開くと次は 9R
 */
const DATE = "2026-09-28";
const VENUE = 13;
const startOf = (n) => {
  const m = 10 * 60 + n * 30;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
const races = Array.from({ length: 12 }, (_, i) => i + 1).map((n) => ({
  raceId: `${DATE}-${VENUE}-${String(n).padStart(2, "0")}`,
  venueCode: VENUE,
  raceNumber: n,
  startTime: startOf(n),
  entries: [],
  predictions: {},
  exhibitionData: [],
  result: null,
}));

async function open(page, at, width = 375) {
  await page.setViewportSize({ width, height: 812 });
  await page.clock.setFixedTime(new Date(`${DATE}T${at}:00+09:00`));
  await page.route("**/api/predictions/**", (r) =>
    r.fulfill({ json: { generatedAt: `${DATE}T00:00:00Z`, updatedAt: `${DATE}T00:00:00Z`, races } }),
  );
  await page.route(/\/rest\/v1\/race_conditions\?.*race_labels/, (r) => r.fulfill({ json: [] }));
  await page.goto(`/venue/${VENUE}`);
  await expect(page.locator(".race-grid > .race-card")).toHaveCount(12, { timeout: 25000 });
}
const note = (page) => page.getByTestId("venue-labels-timing");
const marker = (page) => page.getByTestId("venue-next-race-marker");
// 目印の下端から文の上端まで。読み込みで塊ごと動くので、同じ瞬間に測る
const gapBelowMarker = (page) =>
  note(page).evaluate((n) => {
    const m = document.querySelector("[data-testid='venue-next-race-marker']");
    return Math.round(n.getBoundingClientRect().top - m.getBoundingClientRect().bottom);
  });

for (const width of [375, 1440]) {
  test(`${width}px の昼: 目印のすぐ下に1つだけ出し、着いた1画面に入る`, async ({ page }) => {
    await open(page, "14:10", width);
    await expect(note(page)).toHaveCount(1);
    const gap = await gapBelowMarker(page);
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThanOrEqual(16);
    await expect(note(page)).toBeInViewport({ ratio: 1, timeout: 10000 });
  });
}

test("昼に開いたまま次の締切が進んでも、文の位置は変わらない", async ({ page }) => {
  await open(page, "14:10");
  const place = () =>
    note(page).evaluate((e) => {
      const holder = e.closest(".race-grid > *");
      return [...holder.parentElement.children].indexOf(holder);
    });
  const before = await place();
  await page.clock.setFixedTime(new Date(`${DATE}T15:40:00+09:00`));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForTimeout(500);
  await expect(note(page)).toHaveCount(1);
  expect(await place()).toBe(before);
});

test("朝（1R が締切前）は一覧の頭に1つだけ出す", async ({ page }) => {
  await open(page, "09:00");
  await expect(note(page)).toHaveCount(1);
  await expect(page.locator(".race-grid").getByTestId("venue-labels-timing")).toHaveCount(0);
});

test("昼でも、60分より先のレースが無ければ出さない", async ({ page }) => {
  await open(page, "15:05");
  await expect(marker(page)).toBeVisible();
  await expect(note(page)).toHaveCount(0);
});
