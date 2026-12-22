// /my「お気に入り会場の今日」: ☆0 のとき24会場の札が出て、押すとその場で☆が付き、部品が今日の開催の行に切り替わる（オーナー 2026-12-22）
import { test, expect } from "./fixtures.js";

const open = async (page) => {
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:my", JSON.stringify({ version: 1, scene: "my", items: [{ card: "my.favoriteVenuesToday" }] }));
    localStorage.setItem("boatai-user:favorites:v1", JSON.stringify({ racers: [], venues: [] }));
  });
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".my-part__title h2")).toHaveText("お気に入り会場の今日", { timeout: 20000 });
};

test("☆0なら24会場の札が出て、押すと☆が付いて今日の開催の行になる", async ({ page }) => {
  await open(page);
  const picks = page.locator(".my-part [data-testid=fav-venue-pick]");
  await expect(picks).toHaveCount(24);
  await expect(page.locator(".my-part .my-part-zero")).toHaveText(/お気に入りの会場がまだ無い/);
  await page.locator(".my-part [data-testid=fav-venue-pick]", { hasText: "住之江" }).click();
  const chip = page.locator(".my-part .favorite-runs__chip");
  await expect(chip).toHaveCount(1, { timeout: 30000 });
  await expect(chip).toContainText("住之江");
  await expect(page.locator(".my-part [data-testid=my-fav-picker]")).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("boatai-user:favorites:v1")).venues)).toEqual([12]);
});

test("今日開催の会場が先に並ぶ（開催の札は「今日開催」の見出しの下）", async ({ page }) => {
  await open(page);
  await expect(page.locator(".my-part [data-testid=fav-venue-pick]")).toHaveCount(24);
  await expect(page.locator(".my-part .my-fav-picker__group").first()).toHaveText("今日開催の会場", { timeout: 30000 });
  const opened = page.locator(".my-part .my-fav-picker__grid").first().locator("[data-testid=fav-venue-pick]");
  expect(await opened.count()).toBeGreaterThan(0);
});
