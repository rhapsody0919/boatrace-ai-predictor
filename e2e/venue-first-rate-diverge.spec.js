import { test, expect } from "./fixtures.js";

/**
 * 会場ランキングの「1号艇の1着率（90日）」を、全会場の平均との差を左右に伸ばす棒にする（G4 T-05、RateBars の diverge）。
 *   - 真ん中の点線は全会場の平均（各会場のレース数で重みづけ）。その目盛りに「平均 xx.x%」
 *   - 平均より上の会場は右へ、下の会場は左へ伸びる。値の下にレース数
 *   - 目盛りの文字は両端（±5pt 刻みの最大）と真ん中だけ
 * 会場の集計の列は日次のバッチの値で録画に無いので、行を差し替える（topstart-ratebars.spec.js と同じ技法）。
 */
const venues = [
  [24, "大村", 0.64, 100],
  [3, "江戸川", 0.42, 100],
].map(([code, name, rate, n]) => ({ code, name, avg_first_win_rate: rate, avg_first_win_rate_race_count: n }));

test.use({ viewport: { width: 375, height: 812 } });

test.beforeEach(async ({ page }) => {
  await page.route(
    (url) => url.pathname.endsWith("/rest/v1/venues") && url.search.includes("avg_first_win_rate"),
    (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(venues) }),
  );
});

test("会場の1号艇の1着率: 平均を真ん中にして差を左右に伸ばす", async ({ page }) => {
  await page.goto("/winning-technique?tab=venueranking");
  const fig = page.locator("figure.rb.rb--diverge");
  await expect(fig).toBeVisible({ timeout: 30000 });
  await expect(fig.locator(".rb-row")).toHaveCount(2);

  // 平均は (64×100 + 42×100) / 200 = 53.0%。差は ±11pt なので目盛りの端は ±15pt
  await expect(fig.locator(".rb-tick--ref")).toHaveText("平均 53.0%");
  await expect(fig.locator(".rb-tick").first()).toHaveText("−15pt");
  await expect(fig.locator(".rb-tick").last()).toHaveText("+15pt");

  const [top, bottom] = [fig.locator(".rb-row").nth(0), fig.locator(".rb-row").nth(1)];
  await expect(top.locator(".rb-label")).toHaveText("大村");
  await expect(top.locator(".rb-bar")).toHaveClass(/rb-bar--plus/);
  await expect(top.locator(".rb-value strong")).toHaveText("64.0%");
  await expect(top.locator(".rb-count")).toHaveText("100レース");
  await expect(bottom.locator(".rb-bar")).toHaveClass(/rb-bar--minus/);

  // 右へ伸びる棒は真ん中から始まり、左へ伸びる棒は真ん中で終わる
  const track = await top.locator(".rb-track").boundingBox();
  const plus = await top.locator(".rb-bar").boundingBox();
  const minus = await bottom.locator(".rb-bar").boundingBox();
  const mid = track.x + track.width / 2;
  expect(Math.abs(plus.x - mid)).toBeLessThanOrEqual(1);
  expect(Math.abs(minus.x + minus.width - mid)).toBeLessThanOrEqual(1);
});
