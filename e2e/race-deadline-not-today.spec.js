// 本日でない日のレースも、見出しに締切時刻を出す（#4654 で 768px 以下は下の「データ分析結果（締切 …）」を隠したので、頭が唯一の締切の表示）
import { test, expect, fetchRecorded } from "./fixtures.js";

// race-entrants-strip.spec.js の「本日の締切前」と同じ録画（戸田8R、2026-09-18）。時計を前の日の夜に置き、結果を外して明日の締切前にする
const RACE_ID = "2026-09-18-02-08";

async function openRace(page, width, now) {
  await page.setViewportSize({ width, height: 812 });
  await page.clock.setFixedTime(new Date(now));
  await page.route("**/api/predictions/2026-09-18*", async (route) => {
    try {
      const response = await fetchRecorded(route);
      const body = await response.json();
      const races = (body.races || []).map((race) =>
        race.raceId === RACE_ID ? { ...race, result: null } : race,
      );
      await route.fulfill(response.fulfillOptions({ json: { ...body, races } }));
    } catch (error) {
      // ページが閉じた後の失敗は試験の結果ではない（race-entrants-strip.spec.js と同じ）
      if (page.isClosed() || /has been closed/.test(String(error?.message))) return;
      throw error;
    }
  });
  await page.goto(`/race/${RACE_ID}`);
  await expect(page.getByTestId("race-entrants")).toBeVisible({ timeout: 30000 });
}

for (const width of [375, 1024]) {
  test(`明日の締切前のレースも見出しに日付と締切時刻を出す（${width}px）`, async ({ page }) => {
    await openRace(page, width, "2026-09-17T21:00:00+09:00");
    const h1 = page.locator(".page-header h1");
    await expect(h1.getByTestId("race-detail-deadline")).toHaveText(/^（締切 \d{2}:\d{2}）$/);
    await expect(h1).toContainText("2026年9月18日");
    await expect(h1.getByTestId("race-detail-deadline")).toBeInViewport();
  });
}

test("過去の日付で結果の無いレースも、見出しに日付と締切時刻を出す（締切時刻はいつも出す、オーナー 2026-12-15）", async ({ page }) => {
  // 時計を次の日の夜に置き、結果を外す（中止・結果の取り込み漏れと同じ状態）
  await openRace(page, 375, "2026-09-19T21:00:00+09:00");
  const h1 = page.locator(".page-header h1");
  await expect(h1).toContainText("2026年9月18日");
  await expect(h1.getByTestId("race-detail-deadline")).toHaveText(/^（締切 \d{2}:\d{2}）$/);
});
