// /my「お気に入り会場の今日」: ☆の会場があっても、部品の「＋ お気に入りに追加」で24会場の札が開き、その場で☆を付け外しできる（オーナー 2026-12-23。＋パネルは開かない、保存は押した瞬間）
import { test, expect } from "./fixtures.js";

const favorites = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("boatai-user:favorites:v1")).venues);

const open = async (page, venues) => {
  await page.addInitScript((venues) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:my", JSON.stringify({ version: 1, scene: "my", items: [{ card: "my.favoriteVenuesToday" }] }));
    localStorage.setItem("boatai-user:favorites:v1", JSON.stringify({ racers: [], venues }));
  }, venues);
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".my-part__title h2")).toHaveText("お気に入り会場の今日", { timeout: 20000 });
};

test("☆があっても「＋ お気に入りに追加」で24会場の札が開き、付けると行が増え、もう一度押すと外れる", async ({ page }) => {
  await open(page, [12]);
  await expect(page.locator(".my-part .favorite-runs__chip")).toHaveCount(1, { timeout: 30000 });
  await expect(page.locator(".my-part [data-testid=fav-venue-pick]")).toHaveCount(0); // 開くまでは出さない
  await page.getByTestId("fav-venue-more").click();
  await expect(page.getByRole("dialog")).toHaveCount(0); // ＋パネルは開かない
  await expect(page.locator(".my-part [data-testid=fav-venue-pick]")).toHaveCount(24);
  await expect(page.locator(".my-part [data-testid=fav-venue-pick]", { hasText: "住之江" })).toHaveAttribute("aria-pressed", "true");
  const toda = page.locator(".my-part [data-testid=fav-venue-pick]", { hasText: "戸田" });
  await expect(toda).toHaveAttribute("aria-pressed", "false");
  await toda.click();
  await expect(page.locator(".my-part .favorite-runs__chip")).toHaveCount(2, { timeout: 30000 });
  expect(await favorites(page)).toEqual([12, 2]); // 決定なしでその場で保存
  await toda.click();
  await expect(toda).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".my-part .favorite-runs__chip")).toHaveCount(1);
  expect(await favorites(page)).toEqual([12]);
});

test("最後の☆を外すと、☆0の札（24会場）に戻る", async ({ page }) => {
  await open(page, [12]);
  await page.getByTestId("fav-venue-more").click();
  await page.locator(".my-part [data-testid=fav-venue-pick]", { hasText: "住之江" }).click();
  await expect(page.locator(".my-part .my-part-zero")).toHaveText(/お気に入りの会場がまだ無い/);
  await expect(page.locator(".my-part [data-testid=fav-venue-pick]")).toHaveCount(24);
  expect(await favorites(page)).toEqual([]);
});
