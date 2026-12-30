import { test, expect } from "./fixtures.js";

/**
 * 選手ページの「今節」の段で、順位は取れて着順だけ失敗した時に取り直せることと、失敗の後は高さの確保を外すことを固定する。
 * 4444 は録画の日に今節の順位が出る選手。走の履歴だけが読む払戻の列つきの race_results を 500 にする
 */

test.use({ viewport: { width: 375, height: 812 } });

test("着順だけ失敗: 再読み込みで着順が出る。失敗の間は下に確保の空きを残さない", async ({ page }) => {
  let failing = true;
  await page.route(/\/rest\/v1\/race_results\?select=[^&]*payout_place_1/, (route) =>
    failing ? route.fulfill({ status: 500, json: { message: "stub" } }) : route.fallback(),
  );
  await page.goto("/racer/4444", { waitUntil: "domcontentloaded" });

  const meet = page.locator('section[aria-label="今節"]');
  const finishes = meet.getByTestId("racer-meet-finishes");
  await expect(meet.locator(".racer-meet-standing__rank")).toBeVisible();
  await expect(finishes).toContainText("今節の着順を読み込めませんでした。");
  await expect(meet).toHaveCSS("min-height", "0px");

  failing = false;
  await finishes.getByRole("button", { name: "再読み込み" }).click();
  await expect(finishes.locator("svg")).toBeVisible();
  await expect(finishes).not.toContainText("読み込めませんでした");
});

test("着順の取り直しの間も順位と棒は残り、着順の欄だけ読み込み中になる。もう一度失敗したら同じ失敗の形に戻る", async ({ page }) => {
  let held = null;
  let release;
  await page.route(/\/rest\/v1\/race_results\?select=[^&]*payout_place_1/, async (route) => {
    if (held) await held;
    await route.fulfill({ status: 500, json: { message: "stub" } });
  });
  await page.goto("/racer/4444", { waitUntil: "domcontentloaded" });

  const meet = page.locator('section[aria-label="今節"]');
  const finishes = meet.getByTestId("racer-meet-finishes");
  await expect(finishes).toContainText("今節の着順を読み込めませんでした。");

  const before = (await meet.boundingBox()).height;
  held = new Promise((resolve) => {
    release = resolve;
  });
  await finishes.getByRole("button", { name: "再読み込み" }).click();
  await expect(meet.getByTestId("racer-meet-finishes-loading")).toBeVisible();
  await expect(meet.locator(".racer-meet-standing__rank")).toBeVisible();
  await expect(meet.locator(".racer-meet-standing__plot")).toBeVisible();
  await expect(meet).toHaveCSS("min-height", "0px");
  expect((await meet.boundingBox()).height).toBeCloseTo(before, 0);

  release();
  await expect(finishes).toContainText("今節の着順を読み込めませんでした。");
  await expect(meet.locator(".racer-meet-standing__rank")).toBeVisible();
});

test("順位の取り直しは順位の欄だけ。着順は残り、高さは変わらず、取れたら順位が出る", async ({ page }) => {
  let fails = true;
  let held = null;
  let release = () => {};
  await page.route(/\/rest\/v1\/motor_pretest_stats\?/, async (route) => {
    if (held) await held;
    if (fails) return route.fulfill({ status: 500, json: { message: "stub" } });
    return route.fallback();
  });
  await page.goto("/racer/4444", { waitUntil: "domcontentloaded" });

  const meet = page.locator('section[aria-label="今節"]');
  await expect(meet).toContainText("今節の順位を読み込めませんでした。");
  await expect(meet.getByTestId("racer-meet-finishes")).toBeVisible();
  const before = (await meet.boundingBox()).height;

  held = new Promise((resolve) => {
    release = resolve;
  });
  await meet.getByRole("button", { name: "再読み込み" }).click();
  await expect(meet).toContainText("今節の順位を読み込み中…");
  await expect(meet.getByTestId("racer-meet-finishes")).toBeVisible();
  expect((await meet.boundingBox()).height).toBeCloseTo(before, 0);

  fails = false;
  release();
  await expect(meet.locator(".racer-meet-standing__rank")).toBeVisible();
});
