import { test, expect } from "./fixtures.js";

// F・L の本数の読みは画面の何か所かが使う。基本情報で取り直したら、出走6艇も取り直す（失敗した場所を F なしのまま残さない）
const RACE = "/race/2026-12-05-12-11";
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

test("基本情報の再読み込みで、出走6艇の F も戻る", async ({ page }) => {
  // 遅れて現れる部品も同じ読みを出す。その返事が押す前に成功すると全部が読み直してボタンが消え、押した時に失敗の返事待ちが
  // 残っていると取り直しがそれを使い回してまた失敗する。失敗の表示が出た後の読みは、押すまで返さず、押した後に成功させる
  await page.addInitScript(() => {
    document.addEventListener(
      "click",
      (event) => {
        if (event.target.closest?.(".inline-fetch-error__retry")) window.__retried = true;
      },
      true,
    );
  });
  await page.route(/\/rest\/v1\/race_entries\?select=[^&]*win_rate%2Clocal_win_rate%2Cglobal_2rate/, async (route) => {
    await page.waitForFunction(() => window.__retried || !document.querySelector(".race-basic-info-tab .inline-fetch-error"));
    const retried = await page.evaluate(() => window.__retried === true);
    await route.fulfill({
      status: retried ? 200 : 500,
      contentType: "application/json",
      body: JSON.stringify(retried ? ROWS : { message: "x" }),
    });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(RACE);
  const error = page.locator(".race-basic-info-tab .inline-fetch-error");
  await expect(error).toContainText("F・L の本数", { timeout: 30000 });
  await expect(page.locator(".data-race-table")).toBeVisible();
  const entrants = page.getByTestId("race-entrants");
  await expect(entrants).not.toContainText("F1");

  await error.getByRole("button").click();
  await expect(entrants.locator("li").first()).toContainText("F1");
});
