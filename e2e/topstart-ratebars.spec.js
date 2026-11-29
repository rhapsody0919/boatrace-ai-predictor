import { test, expect } from "./fixtures.js";

/**
 * トップスタートの2つの横棒（G4 T-25、RateBars）。
 *   - 母数の違う2つの率を別々の図に分ける（トップスタート率／トップスタート時の1着率）
 *   - 値の下に「回 / 走」の母数、トップスタート率には「6枠が同じなら16.7%」の点線と、その真下の「16.7%」
 *   - 目盛りの右端は指標ごとに固定（50% と 100%。会場を替えても棒を見比べられる）
 *   - 件数の表は畳む。読み方の文は画面に書かず「?」へ
 *   - ko の 375px で、行の札・棒・値が重ならず画面に入る（縦棒だった頃の chart-axis-labels.spec.js の topstart の観点を引き継ぐ）
 * 集計の表は日次のバッチの値で録画に無いので、行を差し替える（analysis-venue-select.spec.js と同じ技法）。
 */
const rows = [
  [1, 580, 169, 29.14, 109],
  [2, 579, 57, 9.84, 22],
  [3, 581, 60, 10.33, 21],
  [4, 580, 78, 13.45, 27],
  [5, 577, 62, 10.75, 18],
  [6, 577, 46, 7.97, 10],
].map(([b, n, ts, rate, wins]) => ({
  venue_code: 3, boat_number: b, race_count: n, top_start_count: ts, top_start_rate: rate,
  win_count_when_top_start: wins, win_rate_when_top_start: (wins / ts) * 100, last_updated: "2026-11-29",
}));

test.use({ viewport: { width: 375, height: 812 } });

test.beforeEach(async ({ page }) => {
  await page.route("**/rest/v1/top_start_stats*", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(rows) }),
  );
});

test("トップスタート: 2つの横棒に母数・16.7% の線・固定の目盛りを出し、表は畳む", async ({ page }) => {
  await page.goto("/winning-technique?tab=topstart");
  const figs = page.locator(".winning-technique-container figure.rb");
  await expect(figs).toHaveCount(2, { timeout: 30000 });
  const [start, win] = [figs.nth(0), figs.nth(1)];
  await expect(start.locator(".rb-title")).toHaveText("トップスタート率");
  await expect(win.locator(".rb-title")).toHaveText("トップスタート時の1着率");

  await expect(start.locator(".rb-row")).toHaveCount(6);
  await expect(start.locator(".rb-value").first()).toContainText("29.1%");
  await expect(start.locator(".rb-count").first()).toHaveText("169回 / 580走");
  await expect(win.locator(".rb-count").first()).toHaveText("109回 / 169走");

  // 比べる相手の線は上の図だけ。線の値は目盛りに書く
  await expect(start.locator(".rb-ref")).toHaveCount(6);
  await expect(win.locator(".rb-ref")).toHaveCount(0);
  await expect(start.locator(".rb-tick--ref")).toHaveText("16.7%");
  // 目盛りの右端は固定（データの最大 29.1% や 64.5% に合わせて動かない）
  await expect(start.locator(".rb-tick").filter({ hasNotText: "16.7%" }).last()).toHaveText("50%");
  await expect(win.locator(".rb-tick").last()).toHaveText("100%");

  // 縦棒の図（recharts）は使わない。表は畳まれて見えない。読み方の文は「?」の中
  await expect(page.locator(".winning-technique-container .recharts-wrapper")).toHaveCount(0);
  await expect(page.locator(".winning-technique-table")).toBeHidden();
  await expect(page.locator(".winning-technique-container .table-note")).not.toContainText("勝ちきれない");
});

test("ko のトップスタート: 375px で行の札・棒・値が重ならず画面に入る", async ({ page }) => {
  await page.goto("/ko/winning-technique?tab=topstart");
  const row = page.locator("figure.rb").first().locator(".rb-row");
  await expect(row).toHaveCount(6, { timeout: 30000 });
  for (let i = 0; i < 6; i += 1) {
    const [label, track, value] = await Promise.all(
      [".rb-label", ".rb-track", ".rb-value"].map((s) => row.nth(i).locator(s).boundingBox()),
    );
    expect(label.x + label.width).toBeLessThanOrEqual(track.x + 1);
    expect(track.x + track.width).toBeLessThanOrEqual(value.x + 1);
    expect(value.x + value.width).toBeLessThanOrEqual(375);
  }
});
