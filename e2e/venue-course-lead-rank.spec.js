import { test, expect } from "./fixtures.js";
import { VENUE_SUMMARY_STATS as S } from "../src/data/venueSummaryStats.js";
import { VENUE_WATER_PROFILES as W } from "../src/data/venueWaterProfiles.js";
import {
  nearVenuesByWater,
  venueCourse1Rank,
  venueFeatureArticle,
} from "../src/pure/venueCourseFeature.js";

/**
 * 会場ページのコース別の節に、見出しの直下の1文・1コースの24場中の順位・同じ水面で近い会場と記事を出す
 * （会場×特徴の2〜3、オーナー承認 2026-12-04）。
 *
 * - 高い・低いの語は、全国との差が偶然の幅を超えた会場（vsNational.course1）だけ
 * - 順位は1コースの行だけ（2〜6コースには出さない）。丸めた率が同じ会場は「同率」
 * - 近い会場は水質と干満差が同じで1コースの差が3pt以内、最大3。無い会場では欄を出さない
 * - 記事は水面と風の記事、無ければ会場ガイド
 */

const rates = (list) =>
  Object.fromEntries(
    list.map(([code, rate]) => [code, { courses: [{ course: 1, rate }] }]),
  );

test("順位は丸めた率で数え、同じ値は同率", () => {
  const v = rates([[1, 60.04], [2, 59.96], [3, 61], [4, 50]]);
  expect(venueCourse1Rank(v, 3)).toEqual({ rank: 1, tied: false, total: 4 });
  expect(venueCourse1Rank(v, 1)).toEqual({ rank: 2, tied: true, total: 4 });
  expect(venueCourse1Rank(v, 2)).toEqual({ rank: 2, tied: true, total: 4 });
  expect(venueCourse1Rank(v, 4)).toEqual({ rank: 4, tied: false, total: 4 });
});

test("近い会場は同じ水面・3pt以内・差の小さい順に最大3", () => {
  const v = rates([[1, 55], [2, 57], [3, 58.1], [4, 54], [5, 53.5], [6, 52.5], [7, 55]]);
  const p = { waterType: "fresh", tidal: false };
  const w = { 1: p, 2: p, 3: p, 4: p, 5: p, 6: p, 7: { waterType: "sea", tidal: false } };
  expect(nearVenuesByWater(v, w, 1).map((x) => x.code)).toEqual([4, 5, 2]);
  expect(nearVenuesByWater(v, { ...w, 1: undefined }, 1)).toEqual([]);
});

test("記事は風の記事、無ければ会場ガイド、どちらも無ければ無し", () => {
  const guide = { id: "venue-toda" };
  expect(venueFeatureArticle([guide, { id: "toda-wind-guide" }], "toda")).toEqual({ id: "toda-wind-guide", kind: "wind" });
  expect(venueFeatureArticle([guide], "toda")).toEqual({ id: "venue-toda", kind: "guide" });
  expect(venueFeatureArticle([{ id: "x" }], "toda")).toBeNull();
});

const DATE = "2026-09-28";
const edgeData = () => ({
  generatedAt: `${DATE}T00:00:00Z`,
  updatedAt: `${DATE}T00:00:00Z`,
  races: [],
});

async function open(page, venue) {
  await page.clock.setFixedTime(new Date(`${DATE}T14:00:00+09:00`));
  await page.route("**/api/predictions/**", (route) =>
    route.fulfill({ json: edgeData() }),
  );
  await page.goto(`/venue/${venue}`);
  await expect(page.getByTestId("venue-course-section")).toBeAttached({
    timeout: 20000,
  });
  return page.getByTestId("venue-course-section");
}

const rank = (code) => {
  const r = venueCourse1Rank(S.venues, code);
  return `${r.total}場中${r.tied ? "同率" : ""}${r.rank}位`;
};
const r1 = (code) => S.venues[code].courses.find((c) => c.course === 1).rate.toFixed(1);

for (const viewport of [{ width: 375, height: 812 }, { width: 1440, height: 900 }]) {
  test.describe(`${viewport.width}px`, () => {
    test.use({ viewport });

    for (const code of [12, 24, 2]) {
      test(`/venue/${code}: 1文・1コースの順位・近い会場・記事 @blog`, async ({ page }) => {
        const sec = await open(page, code);
        const lead = sec.getByTestId("venue-course-lead");
        await expect(lead).toContainText(`1コースの1着率は${r1(code)}%（${rank(code)}）`);
        const flag = S.venues[code].vsNational.course1;
        if (flag) await expect(lead).toContainText(flag === "higher" ? "より高い" : "より低い");
        else await expect(lead).toContainText("偶然でも出る程度");
        // 順位は1コースの行だけ
        await expect(sec.getByTestId("venue-course-row-1").locator(".venue-course-table__own")).toContainText(rank(code));
        await expect(sec.locator(".venue-course-table__rank")).toHaveCount(1);
        // 近い会場
        const near = nearVenuesByWater(S.venues, W, code);
        const cards = sec.getByTestId("venue-course-near-venue");
        await expect(cards).toHaveCount(near.length);
        for (const [i, v] of near.entries()) {
          await expect(cards.nth(i)).toHaveAttribute("href", `/venue/${v.code}`);
          await expect(cards.nth(i)).toContainText(`1コース ${v.rate.toFixed(1)}%`);
          const box = await cards.nth(i).boundingBox();
          expect(box.height).toBeGreaterThanOrEqual(44);
        }
        // 記事（住之江・大村は水面と風、戸田は会場ガイド）
        const href = { 12: "/blog/suminoe-water-wind-guide", 24: "/blog/omura-wind-direction-guide", 2: "/blog/venue-toda" }[code];
        await expect(sec.getByTestId("venue-course-article")).toHaveAttribute("href", href);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
      });
    }
  });
}
