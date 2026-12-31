// 選手ページの日ごとの展示タイムの図が読めないときも図の枠の高さを保ち、下を上げない
import { test, expect } from "../fixtures.js";

const CHUNK = /\/DailyExhibitionChart[-.][^/]*$/;

for (const width of [375, 1440]) {
  test(`${width}px: 選手ページの図の失敗の枠は、図と同じ高さを保つ`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    // 走ごとの履歴を落として、日ごとの図を出す
    await page.route("**/rest/v1/race_start_timings*", (route) => route.abort());
    let blocked = false;
    await page.route(CHUNK, (route) => (blocked ? route.fulfill({ status: 404, body: "" }) : route.fallback()));
    const height = async (ready) => {
      await page.goto("/racer/3941");
      const card = page.locator(".racer-stat-chart", { has: page.getByRole("heading", { name: "展示タイムの推移" }) });
      await expect(card.locator(ready)).toBeVisible({ timeout: 60000 });
      return (await card.boundingBox()).height;
    };
    const drawn = await height(".recharts-surface");
    blocked = true;
    const failed = await height(".inline-fetch-error");
    expect(Math.abs(failed - drawn), `図 ${drawn}px・失敗 ${failed}px`).toBeLessThanOrEqual(24);
  });
}
