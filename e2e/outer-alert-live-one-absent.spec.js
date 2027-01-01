// 展示後の予想の形で、直前情報（欠場）の読みが1回だけ失敗しても、表・アラート・1着の見込み・着順の見込みで6号艇の扱いがそろい、失敗の枠は1つ・ボタンは1つ
import { test, expect } from "./fixtures.js";
import { RACE_ID, serve } from "./outer-alert-live-mock.js";

test.describe.configure({ timeout: 120_000 });

const ONE_BOX = "展示後の予想・展示の値・欠場の情報を読み込めませんでした";

/** このレースの直前情報の読みのうち、fails(何回目) が true の回だけ失敗させる */
async function open(page, fails) {
  await serve(page, { absentBoat: 6 });
  let n = 0;
  await page.route(`**/rest/v1/exhibition_data*race_id=eq.${RACE_ID}*`, (route) => {
    if (!route.request().url().includes("start_flag")) return route.fallback();
    n += 1;
    return fails(n) ? route.fulfill({ status: 500, json: { message: "boom" } }) : route.fallback();
  });
  await page.goto(`/race/${RACE_ID}?tab=aiPrediction&outer_live=1`);
  await expect(page.getByTestId("oalv-forecast")).toBeVisible({ timeout: 40000 });
}

/** 4か所とも6号艇を欠場として扱う */
async function expectAbsent(page) {
  await expect(page.getByTestId("oalv-boat-6")).toContainText("欠場");
  await expect(page.getByTestId("oaba")).toHaveText("5・6号艇アラート なし（6号艇が欠場）");
  await expect(page.getByTestId("oalv-forecast")).toContainText("欠場艇を含む");
  await expect(page.getByTestId("oalv-forecast").getByText("15%")).toHaveCount(0);
  await expect(page.getByTestId("oapc-finish").locator(".oapc-absent")).toHaveCount(1);
  await expect(page.getByTestId("oalv").getByRole("alert")).toHaveCount(0);
}

for (const [name, fails] of [
  ["最初の1回だけ", (n) => n === 1],
  ["2回目だけ", (n) => n === 2],
]) {
  test(`直前情報の読みが${name}失敗しても、6号艇の扱いがそろう`, async ({ page }) => {
    await open(page, fails);
    const box = page.getByTestId("oalv").getByRole("alert");
    if ((await box.count()) > 0) {
      // 失敗の時はどこも欠場を言い切らない
      await expect(box).toHaveCount(1);
      await expect(box).toContainText(ONE_BOX);
      await expect(page.getByTestId("oalv-boat-6")).toHaveCount(0);
      await expect(page.getByTestId("oaba-6")).toBeVisible();
      await expect(page.getByTestId("oalv-forecast")).toContainText("15%");
      await expect(page.getByTestId("oapc-finish").locator(".oapc-absent")).toHaveCount(0);
      await box.getByRole("button").click();
    }
    await expectAbsent(page);
  });
}

test("直前情報が読めない時は枠とボタンが1つで、通信が戻って押すと4か所がそろう", async ({ page }) => {
  let down = true;
  await open(page, () => down);
  const card = page.getByTestId("oalv");
  await expect(card.getByRole("alert")).toHaveCount(1);
  await expect(card.getByRole("alert")).toContainText(ONE_BOX);
  await expect(card.getByRole("button", { name: "再読み込み" })).toHaveCount(1);
  down = false;
  await card.getByRole("button", { name: "再読み込み" }).click();
  await expectAbsent(page);
});

test("戻った時の読み直しで直前情報だけ失敗しても、欠場の艇は戻らない", async ({ page }) => {
  await serve(page, { live: false, absentBoat: 6 });
  await page.goto(`/race/${RACE_ID}?tab=aiPrediction&outer_live=1`);
  await expect(page.getByTestId("oalv-boat-6")).toContainText("欠場", { timeout: 40000 });
  await page.route("**/rest/v1/exhibition_data*", (route) => route.fulfill({ status: 500, json: { message: "boom" } }));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByTestId("oalv").getByRole("alert")).toHaveText(/展示後の予想を読み込めませんでした/, { timeout: 30000 });
  await expect(page.getByTestId("oalv-boat-6")).toContainText("欠場");
  await expect(page.getByTestId("oaba")).toHaveText("5・6号艇アラート なし（6号艇が欠場）");
});
