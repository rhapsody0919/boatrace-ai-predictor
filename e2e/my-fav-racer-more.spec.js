// /my「お気に入り選手の出走」: 部品の「＋ お気に入りに追加」で選手を探す欄が開き、その場で☆を付け外しできる（オーナー 2026-12-23。＋パネルは開かない、保存は押した瞬間）
import { test, expect } from "./fixtures.js";

const favorites = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("boatai-user:favorites:v1")).racers);

const open = async (page, racers) => {
  await page.addInitScript((racers) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:my", JSON.stringify({ version: 1, scene: "my", items: [{ card: "my.favoriteRuns" }] }));
    localStorage.setItem("boatai-user:favorites:v1", JSON.stringify({ racers, venues: [] }));
  }, racers);
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("fav-racer-more")).toBeVisible({ timeout: 30000 });
};

test("☆があっても「＋ お気に入りに追加」で選手の欄が開き、☆の選手が出て、外すともう一度押して付け直せる", async ({ page }) => {
  await open(page, [4320]);
  await expect(page.locator("[data-testid=fav-racer-pick]")).toHaveCount(0); // 開くまでは出さない
  await page.getByTestId("fav-racer-more").click();
  await expect(page.getByRole("dialog")).toHaveCount(0); // ＋パネルは開かない
  const row = page.locator("[data-testid=fav-racer-pick]").first();
  await expect(row).toHaveAttribute("aria-pressed", "true", { timeout: 30000 });
  await row.click(); // 外す
  expect(await favorites(page)).toEqual([]);
  await expect(row).toHaveAttribute("aria-pressed", "false");
  await row.click(); // 付け直す
  expect(await favorites(page)).toEqual([4320]);
});

test("☆が0でも欄が出て、登録番号で探して押すとその場で☆が付く", async ({ page }) => {
  await open(page, []);
  await page.getByTestId("fav-racer-more").click();
  await expect(page.locator("[data-testid=fav-racer-pick]")).toHaveCount(0); // 欄が空なら☆の選手だけ（0人）
  await page.getByRole("searchbox").fill("4320");
  const row = page.locator("[data-testid=fav-racer-pick]").first();
  await expect(row).toContainText("4320", { timeout: 30000 });
  await row.click();
  expect(await favorites(page)).toEqual([4320]);
  await expect(row).toHaveAttribute("aria-pressed", "true");
});

test("☆が2人いても、外した行は動かず、同じ所をもう一度押すと同じ選手に付け直せる", async ({ page }) => {
  await open(page, [4320, 4444]);
  await page.getByTestId("fav-racer-more").click();
  const rows = page.locator("[data-testid=fav-racer-pick]");
  await expect(rows.first()).toHaveAttribute("aria-pressed", "true", { timeout: 30000 });
  const nameOf = (row) => row.locator("[translate=no]");
  const label = await nameOf(rows.first()).textContent();
  await rows.first().click(); // 外す
  await expect(nameOf(rows.first())).toHaveText(label);
  await expect(rows.first()).toHaveAttribute("aria-pressed", "false");
  await rows.first().click(); // 同じ所を押して付け直す
  await expect(nameOf(rows.first())).toHaveText(label);
  expect((await favorites(page)).length).toBe(2);
});
