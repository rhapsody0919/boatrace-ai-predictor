import { test, expect } from "./fixtures.js";

/**
 * 会場ページ（本日）の末尾の「ボートレース{会場}の出走表・結果・データ」の節（2026-12-02、11月のコアアップデートからの回復の手2）。
 *
 * - ja の本日の /venue/N の最下部（攻略記事の節より後）に h2 と本文1段落。会場名の語「ボートレース{会場}」を本文で受ける
 * - title・description・h1 は変えない（11/26〜28 の変更の効きが未測定）。ここでは h1 が今のままかも見る
 * - 過去日付（/races/:date/:venueCode）と言語版（/en/venue/N）には置かない
 * - 「予想」「競艇」「数え」を出さない（wording-editor 2026-12-02）。横にはみ出さない
 *
 * レースの並びは Edge API を差し替えて固定する（venue-guide-articles.spec.js と同じ形）。
 */

const DATE = "2026-09-28";

const edgeData = (venue) => ({
  generatedAt: `${DATE}T00:00:00Z`,
  updatedAt: `${DATE}T00:00:00Z`,
  races: Array.from({ length: 12 }, (_, i) => i + 1).map((n) => ({
    raceId: `${DATE}-${String(venue).padStart(2, "0")}-${String(n).padStart(2, "0")}`,
    venueCode: venue,
    raceNumber: n,
    startTime: `${String(10 + Math.floor(n / 2)).padStart(2, "0")}:${n % 2 ? "30" : "00"}`,
    entries: [1, 2, 3, 4, 5, 6].map((i) => ({
      number: i,
      name: `テスト選手${i}`,
      grade: "B1",
      age: 30,
      winRate: 5.0,
      localWinRate: 5.0,
      motorNumber: i,
      motor2Rate: 35,
      boatNumber: i,
      boat2Rate: 35,
    })),
    predictions: {},
    exhibitionData: [],
    result: null,
  })),
});

async function open(page, venue, path = `/venue/${venue}`) {
  await page.clock.setFixedTime(new Date(`${DATE}T09:00:00+09:00`));
  await page.route("**/api/predictions/**", (route) =>
    route.fulfill({ json: edgeData(venue) }),
  );
  await page.goto(path);
  await expect(page.locator(".race-card")).toHaveCount(12, { timeout: 30000 });
  await expect(page.getByTestId("venue-course-section")).toBeAttached({
    timeout: 30000,
  });
}

for (const viewport of [
  { width: 375, height: 812 },
  { width: 1280, height: 800 },
]) {
  test.describe(`${viewport.width}px`, () => {
    test.use({ viewport });
    test.describe.configure({ timeout: 120000 });

    for (const { venue, name } of [
      { venue: 1, name: "桐生" },
      { venue: 2, name: "戸田" },
    ]) {
      test(`/venue/${venue}: 最下部に「ボートレース${name}の出走表・結果・データ」`, async ({
        page,
      }) => {
        await open(page, venue);
        const section = page.getByTestId("venue-lead");
        await expect(section).toHaveCount(1);
        await expect(section.locator("h2")).toHaveText(
          `ボートレース${name}の出走表・結果・データ`,
        );
        await expect(section.locator("p")).toContainText(`ボートレース${name}の開催日には、その日の出走表`);
        for (const word of ["予想", "競艇", "数え"]) {
          await expect(section).not.toContainText(word);
        }
        // h1 は今のまま（会場名＋本日のレース・AI予想）
        await expect(page.locator(".page-header h1")).toContainText(name);
        // 本文の要素の中で最後（攻略記事・コース別の節より後）
        const isLast = await page.evaluate(() => {
          const lead = document.querySelector('[data-testid="venue-lead"]');
          const course = document.querySelector('[data-testid="venue-course-section"]');
          return (
            lead.nextElementSibling === null &&
            Boolean(course.compareDocumentPosition(lead) & Node.DOCUMENT_POSITION_FOLLOWING)
          );
        });
        expect(isLast).toBeTruthy();
        await section.scrollIntoViewIfNeeded();
        await expect(section).toBeVisible();
        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
      });
    }

    test("過去日付の /races/:date/1 には置かない", async ({ page }) => {
      await open(page, 1, `/races/${DATE}/1`);
      await expect(page.getByTestId("venue-lead")).toHaveCount(0);
    });

    test("/en/venue/1 には置かない", async ({ page }) => {
      await open(page, 1, "/en/venue/1");
      await expect(page.getByTestId("venue-lead")).toHaveCount(0);
    });
  });
}
