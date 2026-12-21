import { test, expect } from "./fixtures.js";
import { VENUE_SUMMARY_STATS as S } from "../src/data/venueSummaryStats.js";

/**
 * 会場ページの要約（BOA-1189）の「?」: 差の読み方と、偶然の幅を超えた差（Bonferroni を通った物、vsNational）はどれか
 * （plan.md §14 V-22、H5 オーナー承認 12/7）。本文は差の数字だけで、字の判定（高い・多い・はっきりしない）を置かない。
 * 2行目は帯のあるページ・PC の右の列で隠れるので、「?」はいつも出る1行目にあり、どの幅でも押せる。
 */
const DATE = "2026-09-28";

const edgeData = (venue) => ({
  generatedAt: `${DATE}T00:00:00Z`,
  updatedAt: `${DATE}T00:00:00Z`,
  races: Array.from({ length: 12 }, (_, i) => i + 1).map((no) => ({
    raceId: `${DATE}-${String(venue).padStart(2, "0")}-${String(no).padStart(2, "0")}`,
    venueCode: venue,
    raceNumber: no,
    startTime: "23:00",
    raceGrade: null,
    raceTitle: null,
    entries: [],
    predictions: {},
    exhibitionData: [],
    result: null,
  })),
});

async function openVenue(page, venue, path = `/venue/${venue}`) {
  // 取得のキャッシュ（localStorage）に前に開いた会場のレースが残らないよう、開くたびに消す
  await page.addInitScript(() => {
    try {
      window.localStorage.clear();
    } catch {
      // 保存できない環境では何もしない
    }
  });
  await page.clock.setFixedTime(new Date(`${DATE}T10:00:00+09:00`));
  await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edgeData(venue) }));
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".race-card")).toHaveCount(12, { timeout: 20000 });
}

for (const width of [375, 1440]) {
  test(`${width}px: 尼崎は1コースとまくり、多摩川は無し、と「?」で偶然の幅を超えた差を出し分ける`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    // 尼崎: 1コースとまくりは Bonferroni を通る、まくり差しは通らない
    expect(S.venues[13].vsNational).toMatchObject({ course1: "higher", makuri: "lower", makurizashi: null });
    await openVenue(page, 13);
    const summary = page.getByTestId("venue-summary-lines");
    await summary.locator("button").click();
    const note = page.getByRole("note");
    await expect(note).toContainText("この会場では1コースの1着率・まくりです");
    await expect(note).toContainText("引き算");
    // 吹き出しが画面の横からはみ出さない
    const box = await note.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    await page.keyboard.press("Escape");
    // 多摩川: どれも通らない
    expect(S.venues[5].vsNational).toMatchObject({ course1: null, makuri: null, makurizashi: null });
    await openVenue(page, 5);
    await summary.locator("button").click();
    await expect(note).toContainText("偶然のぶれでは説明しにくい差はありません");
  });
}

test("英語: 若松の「?」は1コースの1着率を偶然の幅を超えた差に挙げる", async ({ page }) => {
  await openVenue(page, 20, "/en/venue/20");
  await page.getByTestId("venue-summary-lines").locator("button").click();
  await expect(page.getByRole("note")).toContainText("the course-1 1st-place rate");
});
