// /my のレースボードの会場と R の選び（R1b の2、docs/design/my-dashboard/race-board.md §6、承認の試作 12/01 の2つの選び）。
// 録画の日（2026-12-05、時計 18:15 JST）の今日の開催の場から住之江を選び、R を選ぶと /my?race= で開く。開いた後は選びがそのレースを指す
import { test, expect } from "./fixtures.js";

const pick = (page) => page.getByTestId("my-race-pick");

test("案内の選びで住之江の 12R を選ぶとレースボードが開き、前の R へ移ると選びも追う", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await page.getByRole("tab", { name: "レース" }).click();
  const venue = pick(page).getByRole("combobox", { name: "会場を選ぶ" });
  const race = pick(page).getByRole("combobox", { name: "R を選ぶ" });
  await expect(venue).toBeEnabled({ timeout: 20000 });
  await expect(race).toBeDisabled();
  await expect(venue.locator("option", { hasText: "住之江" })).toHaveCount(1);
  await venue.selectOption({ label: "住之江" });
  await expect(race.locator("option")).toHaveCount(13);
  // 18:15 の時点で 1R（締切 15:27）は締切済、12R（締切 20:36）は印なし
  await expect(race.locator("option").nth(1)).toHaveText("1R 15:27（締切済）");
  await expect(race.locator("option").nth(12)).toHaveText("12R 20:36");
  await race.selectOption("2026-12-05-12-12");
  await expect(page).toHaveURL(/\/my\?race=2026-12-05-12-12$/);
  await expect(page.getByTestId("my-race-head")).toContainText("住之江 12R", { timeout: 20000 });
  await expect(venue).toHaveValue("12");
  await expect(race).toHaveValue("2026-12-05-12-12");
  await page.getByTestId("my-race-head").getByRole("link", { name: "前のレース（11R）" }).click();
  await expect(page).toHaveURL(/\/my\?race=2026-12-05-12-11$/);
  await expect(race).toHaveValue("2026-12-05-12-11");
});
