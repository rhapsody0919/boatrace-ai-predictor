// 今節タブの「6艇の今節の推移」の ST で、出遅れ（L）の走の ST（1.99 等）を値として描かない。
// 値として残すと縦軸が 0〜約2.0 に伸び、残りの 0.1〜0.2 の点が図の端に潰れる（範囲外の P1 候補、取りまとめ 12/12）。
// 録画には L の走が無いので、今節の本番 ST の応答の1行を L（is_late_start・着欄 L、ST 1.99）に差し替える。
// 取得の列に is_late_start を足すと URL が録画と変わるので、録画は列を足す前の URL で引く
import { test, expect, fetchRecorded } from "./fixtures.js";

const trendCard = (page) =>
  page.locator(".rmt-card").filter({ has: page.locator(".rmt-trend-rows") });

test("今節の6艇の推移の ST: 出遅れ（L）の走があっても縦軸は 1 秒未満のまま", async ({
  page,
}) => {
  const patched = [];
  await page.route("**/rest/v1/race_start_timings*", async (route) => {
    const url = route.request().url();
    // 今節の全レースの ST（gte の範囲で引く1本）だけを差し替える
    if (!url.includes("race_id=gte.")) return route.fallback();
    const recordedUrl = url
      .replace("%2Cis_late_start", "")
      .replace(",is_late_start", "");
    const response = await fetchRecorded(route, { url: recordedUrl });
    const rows = await response.json();
    const target = rows.find((r) => r.start_timing != null && !r.is_flying);
    if (target) {
      target.start_timing = 1.99;
      target.is_late_start = true;
      target.finish_mark = "L";
      patched.push(target);
    }
    await route.fulfill(response.fulfillOptions({ json: rows }));
  });

  await page.goto("/race/2026-06-20-13-12");
  await page.locator(".race-tabs-btn", { hasText: "今節" }).click();
  const card = trendCard(page);
  await expect(card.locator(".rmt-trend-row")).toHaveCount(6, {
    timeout: 30000,
  });
  await card.getByRole("button", { name: "ST", exact: true }).click();
  expect(patched.length).toBe(1);

  const ticks = card.locator(".trc-svg g:has(> .trc-grid) > .trc-tick");
  await expect(ticks.first()).toBeVisible();
  // 目盛りの数字は1つおきに空にしてある（labelEvery）。数字の出ている目盛りだけを読む
  const values = (await ticks.allTextContents())
    .map((s) => Number.parseFloat(s))
    .filter((v) => Number.isFinite(v));
  expect(values.length).toBeGreaterThan(1);
  expect(Math.max(...values)).toBeLessThan(1);
});
