// /my の「お気に入り選手の出走」の畳みと0件（docs/design/my-dashboard/ spec §2）。PC もスマホと同じく4件で畳み「あと N件を見る」で開く
// （オーナー 2026-12-03）。出走0件・☆0では文と☆の付け方だけを出し、☆会場・SG・G1・開催場の数の行は出さない（別の部品が出すので2回出さない）
import { test, expect } from "./fixtures.js";
import { RACER, VENUE, routePredictions, setFavorites } from "./favorite-runs-fixture.js";

const part = (page) => page.locator(".my-part", { has: page.locator(".my-part__title h2", { hasText: "お気に入り選手の出走" }) });

async function open(page) {
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".my-dashboard__title")).toBeVisible({ timeout: 20000 });
}

test("1440px でも4件で畳み、「あと N件を見る」で全部開く", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await setFavorites(page, [RACER]);
  await routePredictions(page); // ☆の選手の出走は5件
  await open(page);
  const rows = part(page).locator(".favorite-runs__row");
  await expect(rows.first()).toBeVisible({ timeout: 20000 });
  await expect(rows.filter({ visible: true })).toHaveCount(4);
  const more = part(page).locator(".favorite-runs__toggle--more");
  await expect(more).toBeVisible();
  await more.click();
  await expect(rows.filter({ visible: true })).toHaveCount(5);
});

test("出走0件は文だけで、☆会場・SG・G1・開催場の数の行を出さない", async ({ page }) => {
  await setFavorites(page, [RACER], [VENUE]);
  await routePredictions(page, { withRacer: false });
  await open(page);
  await expect(part(page).locator(".favorite-runs__message")).toContainText("今日は出走なし", { timeout: 20000 });
  await expect(part(page).locator(".favorite-runs__alt-list, .favorite-runs__venue-count")).toHaveCount(0);
});

test("☆0 は文と☆の付け方だけ", async ({ page }) => {
  await routePredictions(page);
  await open(page);
  await expect(part(page).locator(".favorite-runs__message")).toContainText("お気に入りの選手がまだいない", { timeout: 20000 });
  await expect(part(page).locator(".favorite-runs__howto")).toBeVisible();
  await expect(part(page).locator(".favorite-runs__alt-list, .favorite-runs__venue-count")).toHaveCount(0);
});
