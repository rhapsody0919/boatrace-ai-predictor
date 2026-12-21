import { test, expect } from "./fixtures.js";
import { answerRacerRunsFrom203 } from "./racer-scoped-stub.js";

// 選手の成績比較の今の値と推移。今の値（棒）の下に推移を縦に両方出す（オーナー 2026-12-12「時系列のグラフはデフォルトで表示」。
// 2026-11-24 の「今の値｜推移」の2択の札はやめた）。期間の絞り込みは棒にだけ効き、推移の題は指標で変わる。
// 線の点そのものは verify-racer-trend-series（純関数）が見る
const RACE = "/race/2026-09-21-02-05";

test("今の値の棒の下に推移が並び、指標を替えると両方の題が変わる", async ({ page }) => {
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  const now = page.locator(".race-basic-info-tab .trc-head .trc-title");
  const head = page.locator(".race-basic-info-tab .rbit-trend-head");
  await expect(now).toHaveText("勝率の今の値", { timeout: 30000 });
  await expect(page.locator(".race-basic-info-tab .trc-tab")).toHaveCount(0);
  await expect(page.locator(".rbit-period-details")).toHaveCount(1);
  await expect(page.locator(".rbit-bar-row").first()).toBeVisible();
  await expect(head.locator(".trc-title")).toHaveText("勝率の推移（公式の期ごと）");

  await page.locator(".rbit-chip", { hasText: "3連対率" }).first().click();
  await expect(now).toHaveText("3連対率の今の値");
  await expect(head.locator(".trc-title")).toHaveText("3連対率の推移（直近30走ごと）");
  await expect(page.locator(".rbit-period-details")).toHaveCount(1);
  await expect(page.locator(".rbit-bar-row").first()).toBeVisible();
});

test("走の記録の取得に失敗したら、推移は「記録が足りない」でなく失敗と出す", async ({ page }) => {
  await page.route("**/rest/v1/rpc/get_racer_scoped_race_rows*", (route) =>
    route.fulfill({ status: 500, contentType: "application/json", body: '{"message":"e2e","code":"XX000"}' }),
  );
  // 選手の走の元を get_racer_runs に替えた後も同じく失敗させる（R-34）
  await answerRacerRunsFrom203(page, () => null);
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  await expect(page.locator(".race-basic-info-tab .trc-head .trc-title")).toHaveText("勝率の今の値", { timeout: 30000 });
  await page.locator(".rbit-chip", { hasText: "3連対率" }).first().click();
  const wrap = page.locator(".race-basic-info-tab .trc-wrap");
  await expect(wrap.locator('[role="alert"]')).toBeVisible();
  await expect(wrap).not.toContainText("30走に満たない");
});
