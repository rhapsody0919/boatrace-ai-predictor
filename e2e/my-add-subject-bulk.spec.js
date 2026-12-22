// /my の「部品を足す」の☆の一覧: 選ぶのは足す予定（決定まで保存しない）。「☆の N 件を全部選ぶ」で一度に選び、決定で1回に保存し、元に戻すで1回で戻る
import { test, expect } from "./fixtures.js";

const KEY = "boatai-user:layout:my";
const FAV = "boatai-user:favorites:v1";
const dialog = (page) => page.getByRole("dialog");
const stored = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)).items.map((it) => `${it.card}:${it.params?.racerId ?? it.params?.venueCode ?? ""}`), KEY);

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

for (const width of [375, 1440]) {
  test(`${width}px: ☆の会場を全部選んで決定すると3つ足り、元に戻すで1回で戻る。選ぶだけでは保存しない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, { racers: [], venues: [12, 5, 23] });
    await dialog(page).getByRole("button", { name: /会場の進入コース別1着率/ }).click();
    await dialog(page).getByRole("button", { name: "☆の3件を全部選ぶ" }).click();
    await expect(dialog(page).getByRole("group").filter({ hasText: "足す 3" })).toBeVisible();
    expect(await stored(page)).toEqual(["my.formRanking:"]); // 決定までは保存しない
    await dialog(page).getByRole("button", { name: "選択を外す" }).click();
    await expect(dialog(page).getByRole("group")).toHaveCount(0); // 全部外すと帯も消える
    await dialog(page).getByRole("button", { name: "☆の3件を全部選ぶ" }).click();
    await dialog(page).getByRole("button", { name: "決定" }).click();
    await expect(dialog(page)).toHaveCount(0);
    expect(await stored(page)).toEqual(["my.formRanking:", "venue.courseFirstRate:12", "venue.courseFirstRate:5", "venue.courseFirstRate:23"]);
    await page.locator(".app-toast-action").click();
    expect(await stored(page)).toEqual(["my.formRanking:"]);
  });
}

test("選手は行頭の箱で選べて、入っている選手には箱が出ない。☆が1件だけなら「全部選ぶ」は出ない", async ({ page }) => {
  await open(page, { racers: [4320], venues: [] });
  await dialog(page).getByRole("button", { name: /選手の進入コース別成績/ }).click();
  await expect(dialog(page).getByRole("button", { name: /全部選ぶ/ })).toHaveCount(0);
  await dialog(page).getByRole("checkbox", { name: /4320/ }).locator("xpath=ancestor::label").click();
  await dialog(page).getByRole("button", { name: "決定" }).click();
  expect(await stored(page)).toEqual(["my.formRanking:", "racer.courseStats:4320"]);
  await page.locator(".my-dashboard__add").click();
  await dialog(page).getByRole("button", { name: /選手の進入コース別成績/ }).click();
  await expect(dialog(page).getByRole("checkbox")).toHaveCount(0);
  await expect(dialog(page).getByRole("button", { name: /4320/ })).toBeDisabled();
});

test("選んだ会場は押された状態になり、一覧へ戻ると主語の行に選んだ件数（足す N）が出る", async ({ page }) => {
  await open(page, { racers: [], venues: [12, 5] });
  await dialog(page).getByRole("button", { name: /会場の進入コース別1着率/ }).click();
  const tile = dialog(page).getByRole("button", { name: /大村/ });
  await expect(tile).toHaveAttribute("aria-pressed", "false");
  await tile.click();
  await expect(tile).toHaveAttribute("aria-pressed", "true");
  await dialog(page).getByRole("button", { name: /全部選ぶ/ }).click();
  await dialog(page).getByRole("button", { name: /パネルの一覧へ戻る/ }).click();
  await expect(dialog(page).locator('[data-card="venue.courseFirstRate"] .my-add-sheet__state')).toHaveText("足す 3");
});
