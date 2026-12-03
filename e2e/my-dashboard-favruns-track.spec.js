// /my の「お気に入り選手の出走」の中のリンクは my_part_click で送る（spec §6。トップの today_row_click に混ぜない）。
// トップの同じ区画は today_row_click のまま
import { test, expect } from "./fixtures.js";
import { RACER, routePredictions, setFavorites } from "./favorite-runs-fixture.js";

async function prepare(page) {
  await setFavorites(page, [RACER]);
  await routePredictions(page);
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    window.myEvents = [];
    window.gtag = (...args) => window.myEvents.push(args);
  });
}
const events = (page, name) => page.evaluate((n) => window.myEvents.filter((e) => e[1] === n), name);

test("/my の中の行のリンクは my_part_click", async ({ page }) => {
  await prepare(page);
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  const link = page.locator(".my-part", { has: page.locator(".my-part__title h2", { hasText: "お気に入り選手の出走" }) }).locator(".favorite-runs__link").first();
  await expect(link).toBeVisible({ timeout: 20000 });
  await link.evaluate((el) => el.addEventListener("click", (e) => e.preventDefault(), { once: true }));
  await link.click();
  await expect.poll(() => events(page, "my_part_click")).toEqual([["event", "my_part_click", { part_type: "my.favoriteRuns" }]]);
  expect(await events(page, "today_row_click")).toEqual([]);
});

test("トップの同じ区画は today_row_click のまま", async ({ page }) => {
  await prepare(page);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const link = page.locator(".favorite-runs .favorite-runs__link").first();
  await expect(link).toBeVisible({ timeout: 30000 });
  await link.evaluate((el) => el.addEventListener("click", (e) => e.preventDefault(), { once: true }));
  await link.click();
  await expect.poll(async () => (await events(page, "today_row_click")).length).toBe(1);
  expect(await events(page, "my_part_click")).toEqual([]);
});
