import { test, expect } from "./fixtures.js";

/**
 * 選手ページの取得の順（2026-12-28）。名前・プロフィール・公式の期別成績の取得を先に出し、残りは土台の3本
 * （プロフィール・最新の出走・ニュース）が終わってから出す。Google の描画では取得が少しずつしか進まず残りが
 * 打ち切られた（公開 URL のテスト 1回の観測）ので、土台が残りと枠を取り合わないようにする
 */
const FIRST = /\/rest\/v1\/(racer_profiles\?.*racer_id=eq|race_entries\?select=grade(%2C|,)race_id|racer_news\?|racer_period_stats\?.*racer_id=eq)/;

function watchRest(page) {
  const rest = [];
  page.on("request", (r) => {
    if (r.url().includes("/rest/v1/")) rest.push(r.url());
  });
  return () => rest.filter((url) => !FIRST.test(url));
}

test("土台の取得が終わるまで残りを出さず、終わったら残りを出して埋める", async ({ page }) => {
  let release;
  const gate = new Promise((r) => (release = r));
  await page.route("**/rest/v1/racer_news*", async (route) => {
    await gate;
    await route.fallback();
  });
  const others = watchRest(page);
  await page.goto("/racer/4320");
  await expect(page.locator(".racer-profile-loading")).toBeVisible();
  // ニュース（土台の1本）が返らない間、ほかの土台は返っていても残りは出ない
  await page.waitForTimeout(1500);
  expect(others()).toEqual([]);
  release();
  await expect(page.locator(".racer-performance-stats th").first()).toBeVisible();
  await expect(page.locator(".racer-official-bars li").first()).toBeVisible();
  expect(others().length).toBeGreaterThan(10);
});

test("土台が失敗で終わっても、残りは待ち続けない", async ({ page }) => {
  await page.route("**/rest/v1/racer_profiles*", (route) => route.abort());
  const others = watchRest(page);
  await page.goto("/racer/4320");
  await expect(page.locator(".racer-profile-error")).toBeVisible();
  await expect.poll(() => others().length).toBeGreaterThan(0);
});
