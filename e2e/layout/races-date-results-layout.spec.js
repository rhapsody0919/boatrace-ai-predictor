import { test, expect, fetchRecorded } from "../fixtures.js";
import { gotoAndSettle, inspectGrids, expectNoWastedGrids } from "./helpers.js";

/**
 * BOA-1723: 開催日のページ（/races/:date）の全場の結果・配当の一覧は、会場の数が日で変わる（1〜24）。
 * 会場が上限の列数（4列）より少ない日でも、右に空の列・使い残しを出さないことを、会場の数を差し替えて見る。
 * 日付は録画にある固定の過去日（2026-10-16 は13場）。
 */
const DATE = "2026-10-16";

/** その日の予想の応答（軽量版・フル版）の races を、会場コードの小さい順に `venues` 場だけに絞る */
async function capVenues(page, venues) {
  await page.route(new RegExp(`/api/predictions/${DATE}`), async (route) => {
    const response = await fetchRecorded(route);
    const body = await response.json();
    const codes = [...new Set((body.races ?? []).map((r) => r.venueCode))]
      .sort((a, b) => a - b)
      .slice(0, venues);
    await route.fulfill({
      status: response.status(),
      headers: response.headers(),
      json: {
        ...body,
        races: (body.races ?? []).filter((r) => codes.includes(r.venueCode)),
      },
    });
  });
}

test.describe("レイアウト: /races/:date の全場の結果・配当の一覧は、会場が少なくても幅を余らせない（BOA-1723）", () => {
  for (const venues of [1, 2, 3, 5, 13]) {
    test(`会場が${venues}場のとき空トラック・使い残しが出ない`, async ({
      page,
    }) => {
      await capVenues(page, venues);
      await gotoAndSettle(page, `/races/${DATE}`);
      await expect(page.getByTestId("date-results-venue")).toHaveCount(
        venues,
        { timeout: 30000 },
      );
      expectNoWastedGrids(await inspectGrids(page));
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(2);
    });
  }
});
