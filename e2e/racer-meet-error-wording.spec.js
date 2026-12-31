import { test, expect, e2eTodayJST } from "./fixtures.js";

/**
 * 選手ページの「今節」の段の失敗の文を、ほかの節と同じ「〜を読み込めませんでした。」にそろえることを固定する。
 * 今日の走だけを差し替え、節の得点と走の履歴の読みは 500 にする
 */

test.use({ viewport: { width: 375, height: 812 } });

test("節の得点と今節の着順が取れないときは、同じ言い方で失敗を出す", async ({ page }) => {
  const next = `${e2eTodayJST()}-12-09`;
  await page.route("**/rest/v1/**", (route) => {
    const url = decodeURIComponent(route.request().url());
    // プロフィールと公式の期の行は録画のまま（ページ本体を出す）
    if (/\/racer_profiles\?|\/racer_period_stats\?/.test(url)) return route.fallback();
    if (/\/race_entries\?.*race_id=like\./.test(url)) return route.fulfill({ json: [{ race_id: next, boat_number: 4 }] });
    // 今日の走の発走時刻・結果・日目（空で足りる）
    if (/\/(races|race_results|race_conditions)\?/.test(url) && url.includes(next)) return route.fulfill({ json: [] });
    return route.fulfill({ status: 500, json: { message: "stub" } });
  });

  await page.goto("/racer/3941", { waitUntil: "domcontentloaded" });
  const meet = page.locator('section[aria-label="今節"]');
  await expect(meet).toContainText("今節の順位を読み込めませんでした。");
  await expect(meet.getByTestId("racer-meet-finishes")).toContainText("今節の着順を読み込めませんでした。");
  await expect(meet).not.toContainText(/順位は出ていません|結果はまだありません/);
});
