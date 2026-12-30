import { test, expect } from "./fixtures.js";

// 公式の勝率（同じ読みで F・L の本数も来る）の取得の失敗を「—」や F なしに見せない。何が欠けたかを言い、再読み込みで戻る
const RACE = "/race/2026-10-09-20-09";
// 1号艇だけ F1 にした、取り直しの返事
const ROWS = [1, 2, 3, 4, 5, 6].map((n) => ({
  boat_number: n,
  win_rate: 5 + n / 10,
  local_win_rate: 5,
  global_2rate: 30,
  local_2rate: 30,
  global_3rate: 50,
  local_3rate: 50,
  f_count: n === 1 ? 1 : 0,
  l_count: 0,
}));

test("公式の勝率が取れないときは欠けた物を出し、再読み込みで値と F が入る", async ({ page }) => {
  let failing = true;
  await page.route(/\/rest\/v1\/race_entries\?select=[^&]*win_rate%2Clocal_win_rate/, (route) =>
    route.fulfill({
      status: failing ? 500 : 200,
      contentType: "application/json",
      body: JSON.stringify(failing ? { message: "x" } : ROWS),
    }),
  );
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  const error = page.locator(".race-basic-info-tab .inline-fetch-error");
  await expect(error).toContainText("公式の勝率・連対率と F・L の本数を読み込めませんでした", { timeout: 30000 });

  // 公式の率を使わない表示では、率の失敗とは言わず、F・L の欠けだけを言う
  await page.locator(".rbit-chip", { hasText: "平均ST" }).click();
  await expect(error).toContainText("F・L の本数を読み込めませんでした");
  await expect(error).not.toContainText("勝率");
  await page.locator(".rbit-chip", { hasText: "勝率" }).first().click();

  failing = false;
  await error.getByRole("button").click();
  await expect(error).toHaveCount(0);
  const first = page.locator(".rbit-bar-row").first();
  await expect(first.locator(".rbit-value")).toContainText("5.10");
  await expect(first).toContainText("F1");
});
