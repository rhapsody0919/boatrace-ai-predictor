import { test, expect } from "./fixtures.js";

/**
 * /ai-prediction の「公開後の実績（外れも含む全件）」。
 *   - 3日分・各艇25件では率を大きく出さず「n件中m件」を主にし、Wilson の95%の幅・日数・「まだ言えません」を出す
 *   - 比べる相手は同じ線の公開前の率（5号艇 73%・6号艇 68%）。全レースの平均は参考として添える
 *   - 日ごとの表は全日（新しい日が先）。結果を保証しない断りが節にある
 * outer_alert_daily は差し替える。時計は JST 12:00 に固定する。
 */

test.describe.configure({ timeout: 120_000 });

const day = (date, a5, h5, a6, h6) => ({
  race_date: date,
  boats: { 5: { all_n: 400, all_top3: 150, alert_n: a5, alert_top3: h5 }, 6: { all_n: 400, all_top3: 120, alert_n: a6, alert_top3: h6 } },
  alerts: [],
});
const DAILY = [day("2026-12-15", 4, 3, 4, 2), day("2026-12-14", 8, 6, 8, 5), day("2026-12-13", 13, 8, 13, 8)];

test("公開後の実績: 3日分は n件中m件・95%の幅・まだ言えません・公開前の率と比べる・全日の表", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-16T03:00:00Z"));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/outer_alert_daily*", (route) => route.fulfill({ json: DAILY }));
  await page.goto("/ai-prediction");
  const live = page.getByTestId("ai-pred-live");
  await expect(live.getByTestId("ai-pred-live-5")).toBeVisible({ timeout: 30000 });
  await expect(live.getByTestId("ai-pred-live-5")).toContainText("25件中17件");
  await expect(live.getByTestId("ai-pred-live-5")).toContainText("68%（3日分・ありえる範囲 48%〜83%（95%））");
  await expect(live.getByTestId("ai-pred-live-6")).toContainText("25件中15件");
  await expect(live.getByTestId("ai-pred-live-5")).toContainText("公開前の検証の率（2024年1月〜2025年12月2日）: 73%");
  await expect(live.getByTestId("ai-pred-live-6")).toContainText("公開前の検証の率（2024年1月〜2025年12月2日）: 68%");
  // 幅が公開前の率を含むか／含まないかの判定の行は出さない（母集団がずれた相手との比べ、窓口 2026-12-21）
  await expect(live.getByTestId("ai-pred-live-5")).not.toContainText("含みます");
  await expect(live.getByTestId("ai-pred-live-5-incl")).toHaveCount(0);
  await expect(live.getByTestId("ai-pred-live-5")).not.toContainText("同じ基準");
  await expect(page.locator("#backtest")).toContainText("この検証は、登録番号5070以上の選手を全員除きました"); // 検証と本番の新人の除き方の違い（折りたたみの中。閉じていても DOM にある）
  await expect(live.getByTestId("ai-pred-live-unsure")).toContainText("まだ言えません");
  // 件数が少ないうちは率より「n件中m件」を主にする（大きい札の字を小さくする）
  await expect(live.getByTestId("ai-pred-live-5").locator(".ai-pred__big")).toHaveClass(/ai-pred__big--small/);
  const rows = live.getByTestId("ai-pred-live-days").locator("tbody tr");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("12/15");
  await expect(rows.nth(0)).toContainText("4件中3件");
  await expect(rows.nth(2)).toContainText("13件中8件");
  await expect(live).toContainText("全日を出します");
  await expect(live).toContainText("結果を保証するものではありません");
});

test("公開後の実績: 集計が0日なら「まだ出ていません」", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-16T03:00:00Z"));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.goto("/ai-prediction");
  await expect(page.getByTestId("ai-pred-live")).toContainText("公開後の実績の集計はまだ出ていません", { timeout: 30000 });
});
