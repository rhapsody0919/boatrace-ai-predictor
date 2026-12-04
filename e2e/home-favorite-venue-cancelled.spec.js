import { test, expect } from "./fixtures.js";
import { ensureOpenVenues, rewriteTodayRaces, setJstNoon, venueCodeOf } from "./today-races-rewrite.js";
import { RACER, expectVenueCards, routePredictions, setFavorites } from "./favorite-runs-fixture.js";

/**
 * トップの「お気に入りの会場」: 全レースが中止（cancellationStatus confirmed・結果なし）の会場は「本日は中止・順延」と出し、
 * 「本日のレースは終了」と取り違えない（取りまとめの依頼 2026-12-04。中止は races.cancellation_status で決め、結果の有無と時刻からは推さない）。
 * 一部だけ中止で残りが走り終えた会場は今までどおり「終了」。
 */
test.describe.configure({ timeout: 180_000 });

test("全レース中止の☆の会場は「本日は中止・順延」、一部だけ中止の会場は「本日のレースは終了」", async ({ page }) => {
  const info = {};
  await setJstNoon(page);
  await rewriteTodayRaces(page, (venues) => {
    const open = ensureOpenVenues(venues, 2);
    for (const v of venues) for (const r of v.races ?? []) Object.assign(r, { raceGrade: "ippan", cancellationStatus: null });
    // 1つ目: 全レース中止（結果なし）。2つ目: 前半は走り終え（締切が過ぎ）、後半だけ中止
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
  await routePredictions(page, { withRacer: true });
  await page.goto("/");
  await expectVenueCards(page);
  await setFavorites(page, [RACER], [info.allCancelled, info.partly]);
  await page.reload();
  const section = page.getByTestId("favorite-runs");
  await expect(section).toHaveAttribute("data-fav-state", "runs");
  const texts = section.locator(".favorite-runs__chip small");
  await expect(texts.nth(0)).toHaveText("本日は中止・順延");
  await expect(texts.nth(1)).toHaveText("本日のレースは終了");
  // 同じトップの会場一覧も、全中止の会場に「次 NR」を出さない（札と食い違わない）
  const card = page.locator(`a.venue-grid-card[href="/venue/${info.allCancelled}"]`);
  await expect(card).toHaveCount(1);
  await expect(card).not.toContainText(/次 \d+R/);
});
