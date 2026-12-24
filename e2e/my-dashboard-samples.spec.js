// /my の既定の帯と、足す板から足す物の確かめ。帯の見本2枚は ja では出さない（オーナー 2026-12-24「最初の画面の帯から見本2枚を外してよい」。12/1 の「見本で見せる」を置き換える）。
// 主語の要るパネルは足す板の☆の選びの段を開き、会場は☆の会場が先・その下に「ほかの会場」として24会場のどれでも選べる（☆0 の人も足せる。オーナー 2026-12-04 案A）。中身の無い部品は出さない
import { test, expect } from "./fixtures.js";

const open = async (page, favorites = { racers: [4320], venues: [12] }) => {
  await page.addInitScript((favorites) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:favorites:v1", JSON.stringify(favorites));
  }, favorites);
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".my-dashboard__banner .my-add-sets__card").first()).toBeVisible({ timeout: 20000 });
};
const openPart = async (page, name) => {
  await page.getByRole("button", { name: "＋ パネル", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name }).click();
  return dialog;
};

test("ja の帯には見本を出さず、4つのセットを出す（375px で締切の一覧を最初の画面に残すため）", async ({ page }) => {
  await open(page);
  await expect(page.locator(".my-dashboard__sample")).toHaveCount(0);
  await expect(page.locator(".my-dashboard__banner .my-add-sets__card")).toHaveCount(4);
});

test("主語の要るパネルは、足す板の☆の選びの段を開き、選ぶと足せる", async ({ page }) => {
  await open(page);
  const dialog = await openPart(page, /選手の進入コース別成績/);
  await expect(dialog.getByRole("button", { name: /4320/ })).toBeVisible();
  await dialog.getByRole("button", { name: /4320/ }).click();
  await dialog.getByRole("button", { name: "決定" }).click();
  await expect(page.locator(".my-part__more").last()).toHaveAttribute("href", "/racer/4320#racer-course-section");
});

test("☆0 の人も、会場のパネルから24会場を選んで足せる", async ({ page }) => {
  await open(page, { racers: [], venues: [] });
  const dialog = await openPart(page, /会場の進入コース別1着率/);
  await expect(dialog.locator(".my-add-sheet__opt--subject")).toHaveCount(24);
  await expect(dialog.getByRole("heading", { name: "ほかの会場" })).toHaveCount(0);
  await dialog.getByRole("button", { name: /住之江/ }).click();
  await dialog.getByRole("button", { name: "決定" }).click();
  await expect(page.locator(".my-part__title h2").last()).toHaveText("住之江の進入コース別1着率（直近1年）");
});

test("☆の会場がある人は☆の会場が先で、その下の「ほかの会場」に残りの23会場", async ({ page }) => {
  await open(page, { racers: [], venues: [12] });
  const dialog = await openPart(page, /会場の進入コース別1着率/);
  const rows = dialog.locator(".my-add-sheet__opt--subject");
  await expect(rows).toHaveCount(24);
  await expect(rows.first()).toContainText("住之江");
  await expect(dialog.getByRole("heading", { name: "ほかの会場" })).toBeVisible();
});
