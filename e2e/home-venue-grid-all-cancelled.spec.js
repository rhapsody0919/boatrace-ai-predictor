import { test, expect } from "./fixtures.js";
import { ensureOpenVenues, rewriteTodayRaces, setJstNoon, venueCodeOf } from "./today-races-rewrite.js";
import { expectVenueCards } from "./favorite-runs-fixture.js";

/**
 * トップの会場一覧: 全レースが中止（cancellationStatus confirmed・結果なし）の会場のカードは「全レース中止・順延」と出し、
 * 「全レース終了」と取り違えない（お気に入りの会場の「本日は中止・順延」とそろえる。取りまとめの依頼 2026-12-04）。
 * 一部だけ中止で残りが走り終えた会場は「全レース終了」のまま。
 */
test.describe.configure({ timeout: 180_000 });

test("全レース中止の会場のカードは「全レース中止・順延」、一部だけ中止の会場は「全レース終了」", async ({ page }) => {
  const info = {};
  await setJstNoon(page);
  await rewriteTodayRaces(page, (venues) => {
    const open = ensureOpenVenues(venues, 2);
    for (const v of venues) for (const r of v.races ?? []) Object.assign(r, { raceGrade: "ippan", cancellationStatus: null });
    for (const r of open[0].races) Object.assign(r, { cancellationStatus: "confirmed", result: null });
    // 録画に1レースしかない会場でも「走り終えたレース」と「中止のレース」の両方を持たせる
    if (open[1].races.length < 2) open[1].races.unshift({ ...open[1].races[0], raceNo: 1 });
    const last = Math.max(...open[1].races.map((r) => r.raceNo));
    for (const r of open[1].races)
      if (r.raceNo === last) Object.assign(r, { cancellationStatus: "confirmed", result: null });
      else r.startTime = "00:00";
    info.allCancelled = venueCodeOf(open[0]);
    info.partly = venueCodeOf(open[1]);
  });
  await page.goto("/");
  await expectVenueCards(page);
  const card = (code) => page.locator(`a.venue-grid-card[href="/venue/${code}"]`);
  await expect(card(info.allCancelled)).toHaveCount(1);
  await expect(card(info.allCancelled)).toContainText("全レース中止・順延");
  await expect(card(info.allCancelled)).not.toContainText("全レース終了");
  await expect(card(info.partly)).toContainText("全レース終了");
});
