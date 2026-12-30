import { test, expect } from "./fixtures.js";

// 公式の勝率の取得の失敗を「—」（値が無い）だけにしない。失敗の表示と再読み込みを出す
const RACE = "/race/2026-10-09-20-09";

test("公式の勝率が取れないときは失敗を出し、再読み込みで値が入る", async ({ page }) => {
  let failing = true;
  await page.route(/\/rest\/v1\/race_entries\?select=[^&]*win_rate%2Clocal_win_rate/, (route) =>
    failing
      ? route.fulfill({ status: 500, contentType: "application/json", body: '{"message":"x"}' })
      : route.fallback(),
  );
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  const error = page.locator(".race-basic-info-tab .inline-fetch-error");
  await expect(error).toBeVisible({ timeout: 30000 });

  failing = false;
  await error.getByRole("button").click();
  await expect(error).toHaveCount(0);
  await expect(page.locator(".rbit-bar-row .rbit-value").first()).toContainText(/\d\.\d{2}/);
});
