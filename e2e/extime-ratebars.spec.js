import { test, expect } from "./fixtures.js";

/**
 * 展示タイム最速の2つの横棒（G4 T-26、トップスタート T-25 と同じ部品 RateBars）。
 *   - 母数の違う2つの率を別々の図に分ける（展示タイム最速率／最速時の1着率）
 *   - 値の下に「回 / 走」の母数、最速率には「6枠が同じなら16.7%」の点線と、その真下の「16.7%」
 *   - 目盛りの右端は指標ごとに固定（50% と 100%）
 *   - 件数の表は畳む。読み方の文は画面に書かず「?」へ
 * 集計の表は日次のバッチの値で録画に無いので、行を差し替える（topstart-ratebars.spec.js と同じ技法）。
 */
const rows = [
  [1, 580, 150, 25.86, 98],
  [2, 579, 90, 15.54, 25],
  [3, 581, 85, 14.63, 20],
  [4, 580, 95, 16.38, 22],
  [5, 577, 80, 13.86, 12],
  [6, 577, 80, 13.86, 8],
].map(([b, n, fc, rate, wins]) => ({
  venue_code: 3, boat_number: b, race_count: n, fastest_count: fc, fastest_rate: rate,
  win_count_when_fastest: wins, win_rate_when_fastest: (wins / fc) * 100, last_updated: "2026-11-29",
}));

test.use({ viewport: { width: 375, height: 812 } });

test.beforeEach(async ({ page }) => {
  await page.route("**/rest/v1/exhibition_time_top_stats*", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(rows) }),
  );
});

test("展示タイム最速: 2つの横棒に母数・16.7% の線・固定の目盛りを出し、表は畳む", async ({ page }) => {
  await page.goto("/winning-technique?tab=extime");
  const figs = page.locator(".winning-technique-container figure.rb");
  await expect(figs).toHaveCount(2, { timeout: 30000 });
  const [fast, win] = [figs.nth(0), figs.nth(1)];
  await expect(fast.locator(".rb-title")).toHaveText("展示タイム最速率");
  await expect(win.locator(".rb-title")).toHaveText("最速時の1着率");

  await expect(fast.locator(".rb-row")).toHaveCount(6);
  await expect(fast.locator(".rb-value").first()).toContainText("25.9%");
  await expect(fast.locator(".rb-count").first()).toHaveText("150回 / 580走");
  await expect(win.locator(".rb-count").first()).toHaveText("98回 / 150走");

  await expect(fast.locator(".rb-ref")).toHaveCount(6);
  await expect(win.locator(".rb-ref")).toHaveCount(0);
  await expect(fast.locator(".rb-tick--ref")).toHaveText("16.7%");
  await expect(fast.locator(".rb-tick").filter({ hasNotText: "16.7%" }).last()).toHaveText("50%");
  await expect(win.locator(".rb-tick").last()).toHaveText("100%");

  await expect(page.locator(".winning-technique-container .recharts-wrapper")).toHaveCount(0);
  await expect(page.locator(".winning-technique-table")).toBeHidden();
  await expect(page.locator(".winning-technique-container .table-note .term-hint__button")).toHaveCount(1);
});
