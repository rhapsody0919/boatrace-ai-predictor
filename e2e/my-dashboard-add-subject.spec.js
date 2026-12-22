// /my の「部品を足す」で、主語の要る部品（選手・会場のコース別）を☆から選ぶ（T4c-2、screens §3）。
// ☆の一覧から選ぶと部品が出る。置いてある主語は「✓ 入っている」。☆0 は☆の付け方の案内とリンク
import { test, expect } from "./fixtures.js";

const KEY = "boatai-user:layout:my";
const FAV = "boatai-user:favorites:v1";
const dialog = (page) => page.getByRole("dialog");

async function open(page, favorites) {
  await page.addInitScript(({ KEY, FAV, favorites }) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem(KEY, JSON.stringify({ version: 1, scene: "my", items: [{ card: "my.formRanking" }] }));
    localStorage.setItem(FAV, JSON.stringify(favorites));
  }, { KEY, FAV, favorites });
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".my-dashboard__title")).toBeVisible({ timeout: 20000 });
  await page.locator(".my-dashboard__add").click();
}

test("☆の会場から選んで足すと「◯◯の進入コース別1着率」が出る。もう一度開くと入っている", async ({ page }) => {
  await open(page, { racers: [4320], venues: [12] });
  await dialog(page).getByRole("button", { name: /会場の進入コース別1着率/ }).click();
  await dialog(page).getByRole("button", { name: /住之江/ }).click();
  await expect(dialog(page)).toBeVisible(); // 選ぶだけでは足さない。帯の「決定」で足す（2026-12-22）
  await dialog(page).getByRole("button", { name: "決定" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator(".my-part__title h2").last()).toHaveText("住之江の進入コース別1着率（直近1年）");
  await page.locator(".my-dashboard__add").click();
  await dialog(page).getByRole("button", { name: /会場の進入コース別1着率/ }).click();
  await expect(dialog(page).getByRole("button", { name: /住之江/ })).toBeDisabled();
});

test("☆の選手から選んで足すと選手の部品が出る", async ({ page }) => {
  await open(page, { racers: [4320], venues: [] });
  await dialog(page).getByRole("button", { name: /選手の進入コース別成績/ }).click();
  await dialog(page).getByRole("button", { name: /4320/ }).click();
  await dialog(page).getByRole("button", { name: "決定" }).click();
  await expect(page.locator(".my-part__more").last()).toHaveAttribute("href", "/racer/4320#racer-course-section");
});

test("☆0 は☆の付け方の案内とリンク", async ({ page }) => {
  await open(page, { racers: [], venues: [] });
  await dialog(page).getByRole("button", { name: /選手の進入コース別成績/ }).click();
  await expect(dialog(page).locator(".my-add-sheet__hint")).toContainText("☆を付けると");
  await expect(dialog(page).getByRole("link", { name: "選手を探す" })).toHaveAttribute("href", "/racers");
});

test("選手名を取れないときも☆の一覧は「登録番号 N」で誰かを示す", async ({ page }) => {
  await page.route("**/rest/v1/racer_profiles*", (route) => route.fulfill({ status: 500, body: "{}" }));
  await open(page, { racers: [4320], venues: [] });
  await dialog(page).getByRole("button", { name: /選手の進入コース別成績/ }).click();
  await expect(dialog(page).getByRole("button", { name: /登録番号 4320/ })).toBeVisible();
});
