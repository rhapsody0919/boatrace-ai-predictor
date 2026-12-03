import { test, expect } from "./fixtures.js";
import { gotoAnalysisTabOnFixedDate } from "./smoke/helpers.js";

/**
 * 全国勝率の変化ランキング（RacerFormRankingChart）の取得の失敗の表示。
 *   - 本日のレースの取得が失敗したら、共通の InlineFetchError（role="alert"）を出し、取得の生のエラー文を出さない
 *   - 「本日のレースなし」（空の表示）と取り違えない
 *   - 「再読み込み」でこの部分だけ取り直し、成功すればランキングを出す
 * 固定日（ANALYSIS_FIXED_DATE）の録画で開く（formranking-diffbars.spec.js と同じ技法）。
 */
const TODAY_RACES = /\/rest\/v1\/races\?.*race_date=eq\./;

test("変化ランキング: 取得の失敗は InlineFetchError で出し、取り直せる", async ({
  page,
}) => {
  let failing = true;
  await page.route(TODAY_RACES, (route) =>
    failing
      ? route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ message: "fake failure", code: "XX000" }),
        })
      : route.fallback(),
  );

  await gotoAnalysisTabOnFixedDate(page, "formranking", { withRace: false });
  const container = page.locator(".motor-condition-container");
  const alert = container.locator(".inline-fetch-error[role='alert']");
  await expect(alert).toBeVisible({ timeout: 15000 });
  await expect(container).not.toContainText("fake failure");
  await expect(container.locator(".empty-state")).toHaveCount(0);

  failing = false;
  await alert.locator(".inline-fetch-error__retry").click();
  await expect(container.locator(".frd--up .frd-row").first()).toBeVisible({
    timeout: 15000,
  });
  await expect(alert).toHaveCount(0);
});
