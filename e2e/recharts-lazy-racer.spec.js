// 選手ページの日ごとの展示タイムの図の部品は、走ごとの履歴が使えないと決まってから読み、失敗は図の枠で受ける。
import { test, expect } from "./fixtures.js";

const CHUNK = /\/DailyExhibitionChart[-.][^/]*$/;

test("履歴がある選手は日ごとの図の部品を読まない", async ({ page }) => {
  let asked = 0;
  await page.route(CHUNK, (route) => {
    asked++;
    return route.fallback();
  });
  await page.goto("/racer/3941");
  await expect(page.locator('.racer-performance-stats[data-snapshot-history="done"]')).toBeVisible({ timeout: 60000 });
  await expect(page.getByRole("heading", { name: "展示タイムの推移" })).toBeVisible();
  expect(asked).toBe(0);
});

test("履歴が取れず図の部品も取れないときは図の枠だけが失敗する", async ({ page }) => {
  // 履歴の読みの1つ（本番ST）を落とし、日ごとの図に落とす
  await page.route("**/rest/v1/race_start_timings*", (route) => route.abort());
  await page.route(CHUNK, (route) => route.fulfill({ status: 404, body: "" }));
  await page.goto("/racer/3941");
  await expect(page.locator(".racer-stat-chart .inline-fetch-error")).toContainText("展示タイムの図を読み込めませんでした", { timeout: 60000 });
  await expect(page.locator(".racer-profile-header h1")).toHaveText("池田浩二");
});
