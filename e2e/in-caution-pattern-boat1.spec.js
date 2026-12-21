/**
 * イン崩れのタブの出現パターンは1号艇が1着の場合で出す（AI の本命に依らない）。
 * タブの問いは「1号艇が1着を逃すか」。AI 予想とイン崩れ注意度は別の部品（オーナー 12/12、案 a）。
 * 録画の AI の本命（unified）は1号艇なので、全モデルの本命を3号艇に差し替え、本命に依ると見出しが「3号艇」になる形で確かめる。
 */
import { test, expect, fetchRecorded } from "./fixtures.js";
import { openFixedRaceBeforeStart, FIXED_RACE_DATE, FIXED_RACE_ID } from "./smoke/helpers.js";

// helpers の route（発走前にする）より後に登録し先に当たる。同じく結果を消し、本命を3号艇にする
async function routeTopPickThree(page) {
  await page.route(`**/api/predictions/${FIXED_RACE_DATE}*`, async (route) => {
    const response = await fetchRecorded(route);
    const body = await response.json();
    const races = (body.races || []).map((race) => {
      if (race.raceId !== FIXED_RACE_ID) return race;
      const predictions = Object.fromEntries(
        Object.entries(race.predictions || {}).map(([k, v]) => [
          k,
          v ? { ...v, topPick: 3, top3: [3, 2, 5] } : v,
        ]),
      );
      return { ...race, result: null, predictions };
    });
    await route.fulfill({ status: response.status(), headers: response.headers(), json: { ...body, races } });
  });
}

test("イン崩れのタブの出現パターンは、AI の本命（3号艇）でなく1号艇が1着の場合を出す", async ({
  page,
}) => {
  await openFixedRaceBeforeStart(page);
  await routeTopPickThree(page);
  await page.reload();
  await page.locator('.race-tabs-btn[data-tab-id="aiPrediction"]').click();
  await expect(page.locator(".in-caution-tab")).toBeVisible({ timeout: 15000 });

  const button = page.locator(".in-caution-tab .outcome-pattern-preview .expand-button");
  await expect(button).toContainText("1号艇が1着の場合の出現パターン", { timeout: 15000 });

  await button.click();
  await expect(page.locator(".outcome-preview-wins")).toContainText("1号艇", { timeout: 15000 });
});

test("1号艇が直前情報で欠場のレースでは、イン崩れのタブに1号艇の出現パターンを出さない（カードと同じ）", async ({
  page,
}) => {
  await page.route("**/rest/v1/exhibition_data*", async (route) => {
    const response = await fetchRecorded(route);
    const rows = await response.json();
    const marked = Array.isArray(rows)
      ? rows.map((r) => (r.boat_number === 1 ? { ...r, is_absent: true } : r))
      : rows;
    await route.fulfill({ status: response.status(), headers: response.headers(), json: marked });
  });
  await openFixedRaceBeforeStart(page);
  await page.locator('.race-tabs-btn[data-tab-id="aiPrediction"]').click();
  await expect(page.locator(".in-caution-tab")).toBeVisible({ timeout: 15000 });
  // カードが欠場で値を隠したのを待ってから、出現パターンが無いことを見る
  await expect(page.locator(".in-caution-tab .in-caution-empty")).toBeVisible({ timeout: 15000 });
  await expect(page.locator(".in-caution-tab .outcome-pattern-preview")).toHaveCount(0);
});
