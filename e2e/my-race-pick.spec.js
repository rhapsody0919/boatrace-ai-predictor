// /my のレースボードの会場と R の選び（R1b の2、docs/design/my-dashboard/race-board.md §6）。
// オーナー 2026-12-16「ドロップダウンではなく、トップページと同じようにマップで選べたほうが良い」で、2つの select を
// トップの24会場の一覧（VenueGrid）と R の札の行に替えた。録画の日（2026-12-05、時計 18:15 JST）の今日の開催の場から住之江を選び、
// 会場の札を押すとその場の次の R が開く。R の札は締切の時刻つき（締切済に印）。開いた後は選びがそのレースを指す
import { test, expect } from "./fixtures.js";

const pick = (page) => page.getByTestId("my-race-pick");

test("案内の選びで住之江の 12R を選ぶとレースボードが開き、前の R へ移ると選びも追う", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await page.getByRole("tab", { name: "レース" }).click();
  // 開催の無い場は押せない（リンクでなく div）。住之江は開催中でリンク
  const venue = pick(page).locator("a.venue-grid-card", { hasText: "住之江" });
  await expect(venue).toBeVisible({ timeout: 20000 });
  await expect(pick(page).locator("select")).toHaveCount(0);
  await venue.click();
  await expect(page).toHaveURL(/\/my\?race=2026-12-05-12-\d\d$/);
  await expect(page.getByTestId("my-race-head")).toContainText("住之江", { timeout: 20000 });
  // R の札は 12 個。18:15 の時点で 1R（締切 15:27）は締切済、12R（締切 20:36）は印なし
  const races = pick(page).getByRole("list", { name: "R を選ぶ" }).getByRole("link");
  await expect(races).toHaveCount(12);
  await expect(races.nth(0)).toHaveText("1R15:27（締切済）");
  await expect(races.nth(11)).toHaveText("12R20:36");
  await races.nth(11).click();
  await expect(page).toHaveURL(/\/my\?race=2026-12-05-12-12$/);
  await expect(page.getByTestId("my-race-head")).toContainText("住之江 12R", { timeout: 20000 });
  await expect(races.nth(10)).not.toHaveAttribute("aria-current", "page");
  await expect(pick(page).locator("select")).toHaveCount(0);
  await expect(races.nth(11)).toHaveAttribute("aria-current", "page");
  await page.getByTestId("my-race-head").getByRole("link", { name: "前のレース（11R）" }).click();
  await expect(page).toHaveURL(/\/my\?race=2026-12-05-12-11$/);
  await expect(races.nth(10)).toHaveAttribute("aria-current", "page");
  await expect(races.nth(11)).not.toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("my-race-head")).toContainText("住之江 11R", { timeout: 20000 });
});
