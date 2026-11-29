import { test, expect } from "./fixtures.js";

/**
 * 会場ランキングの「本日」（G4 T-06〜T-08）。4つの順位の表（固い場・荒れている場・逃げ率・万舟率 TOP5）をやめ、
 * ボタンで指標を切り替えて、本日の全会場を灰の横棒で並べる（plan.md §14: 値・母数・比べる相手、判定の言い方をしない）。
 *   - 1号艇の逃げ率の母数は結果の確定したレース、万舟率・平均配当の母数は3連単の配当があるレース
 *   - 点線は本日の全会場の値（分子と分母を足してから割る）
 * 本日の races・race_results は録画の日とずれうるので、行を差し替える（topstart-ratebars.spec.js と同じ技法）。
 * 桐生: 5レース（逃げ3、配当 1,000・2,000・3,000・20,000・なし）、戸田: 3レース（逃げ1、配当 500×3）
 */
const races = [
  ...["k1", "k2", "k3", "k4", "k5"].map((race_id) => ({ race_id, venue_code: 1 })),
  ...["t1", "t2", "t3"].map((race_id) => ({ race_id, venue_code: 2 })),
];
const result = (race_id, nige, payout_trio) => ({
  race_id, rank1: nige ? 1 : 3, winning_technique: nige ? "逃げ" : "まくり", payout_trio, race_status: null,
});
const results = [
  result("k1", true, 1000), result("k2", true, 2000), result("k3", true, 3000),
  result("k4", false, 20000), result("k5", false, null),
  result("t1", true, 500), result("t2", false, 500), result("t3", false, 500),
];

test.use({ viewport: { width: 375, height: 812 } });

test.beforeEach(async ({ page }) => {
  await page.route("**/rest/v1/races?select=race_id%2Cvenue_code*", (route) => route.fulfill({ json: races }));
  await page.route("**/rest/v1/race_results?select=race_id%2Crank1*", (route) => route.fulfill({ json: results }));
});

test("本日の会場ランキング: 指標を切り替え、母数と全会場の点線を出す", async ({ page }) => {
  await page.goto("/winning-technique?tab=venueranking");
  const fig = page.locator("figure.rb:not(.rb--diverge)");
  await expect(fig.locator(".rb-row")).toHaveCount(2, { timeout: 30000 });

  // 1号艇の逃げ率（既定）: 桐生 3/5、戸田 1/3、全会場 4/8
  const first = fig.locator(".rb-row").first();
  await expect(first.locator(".rb-label")).toHaveText("桐生");
  await expect(first.locator(".rb-value strong")).toHaveText("60.0%");
  await expect(first.locator(".rb-count")).toHaveText("3回 / 5レース");
  await expect(fig.locator(".rb-tick--ref")).toHaveText("50.0%");

  // 万舟率: 母数は配当のあるレース（桐生 1/4）
  await page.getByRole("button", { name: "万舟率" }).click();
  await expect(first.locator(".rb-value strong")).toHaveText("25.0%");
  await expect(first.locator(".rb-count")).toHaveText("1回 / 4レース");
  await expect(fig.locator(".rb-tick--ref")).toHaveText("14.3%");

  // 平均配当: 桐生 26,000÷4、全会場 27,500÷7
  await page.getByRole("button", { name: "平均配当" }).click();
  await expect(first.locator(".rb-value strong")).toHaveText("¥6,500");
  await expect(first.locator(".rb-count")).toHaveText("4レース");
  await expect(fig.locator(".rb-tick--ref")).toHaveText("¥3,929");

  // 順位の表と判定の題は出さない。注は1回だけ
  await expect(page.locator(".motor-ranking-table")).toHaveCount(0);
  await expect(page.locator(".motor-condition-container")).not.toContainText("固い場");
  await expect(page.locator(".table-note", { hasText: "3レース以上の会場だけ" })).toHaveCount(1);
});
