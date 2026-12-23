import { test, expect } from "./fixtures.js";

/**
 * 会場ページ（本日）の節の帯（SG・G1・G2 の開催中）が、開いたときの自動スクロールで隠れないこと（導線の点検 2026-12-01、
 * 取りまとめの判断 B）。帯は会場カードの頭（次のレースの直前の塊）に置き、着いた1画面に帯と次のレースの目印が並ぶ。
 * 以前は帯が一覧の頭にあり、昼に開くと済んだレースのカードの上へ隠れていた。
 * レースは 1R 10:30〜12R 16:00（30分おき）、14:00 に開くと次は 8R（7R までが締切後）。
 */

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

for (const [scene, at] of [
  ["朝（済んだレース無し）", "09:00"],
  ["昼（8R が次）", "14:00"],
]) {
  test(`375px の${scene}: 着いた1画面に節の帯（昼は次のレースの目印も）が入る`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.addInitScript(() => {
      try {
        window.localStorage.clear();
      } catch {
        // 保存できない環境では何もしない
      }
    });
    await page.clock.setFixedTime(new Date(`${DATE}T${at}:00+09:00`));
    await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edgeData() }));
    await page.route("**/rest/v1/race_series*", (route) => route.fulfill({ json: SERIES }));
    await page.goto(`/venue/${VENUE}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".race-card")).toHaveCount(12, { timeout: 20000 });
    const banner = page.getByTestId("venue-meet-banner");
    await expect(banner).toBeVisible({ timeout: 20000 });
    // 自動スクロールの合わせ直し（最大5秒）が落ち着いてから、帯と目印が画面の中に在るかを見る。
    // 固定の待ちだと遅い CI で合わせ直しの途中を見るので、スクロール位置が 1.5 秒動かなくなるまで待つ
    {
      let lastY = -1;
      let since = 0;
      await expect
        .poll(
          async () => {
            const y = await page.evaluate(() => window.scrollY);
            const now = Date.now();
            if (y !== lastY) {
              lastY = y;
              since = now;
            }
            return now - since >= 1500;
          },
          { timeout: 20000, intervals: [200] },
        )
        .toBe(true);
    }
    const inView = (loc) =>
      loc.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const header = document.querySelector(".app-header")?.getBoundingClientRect().bottom ?? 0;
        return r.top >= header - 1 && r.bottom <= window.innerHeight + 1;
      });
    expect(await inView(banner), "節の帯が画面の中").toBe(true);
    // 朝（1R が発走前）は自動スクロールせず、会場カードと帯は一覧の頭に出る（目印は出ない。BOA-546）
    if (at !== "09:00") {
      expect(await inView(page.getByTestId("venue-next-race-marker")), "次のレースの目印が画面の中").toBe(true);
    }
  });
}

test("375px の昼: 節の帯の取得が遅れても、着いた後に次のレースの目印が下へずれない（ファン評価 #3975）", async ({ page }) => {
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
  await page.route("**/rest/v1/race_series*", async (route) => {
    await new Promise((r) => setTimeout(r, 3000));
    await route.fulfill({ json: SERIES });
  });
  await page.goto(`/venue/${VENUE}`, { waitUntil: "domcontentloaded" });
  const marker = page.getByTestId("venue-next-race-marker");
  await expect(marker).toBeVisible({ timeout: 20000 });
  await page.waitForTimeout(500);
  const topOf = () => marker.evaluate((el) => el.getBoundingClientRect().top);
  const before = await topOf();
  await expect(page.getByTestId("venue-meet-banner")).toBeVisible({ timeout: 20000 });
  expect(Math.abs((await topOf()) - before), "帯が出た後の目印のずれ").toBeLessThanOrEqual(2);
});
