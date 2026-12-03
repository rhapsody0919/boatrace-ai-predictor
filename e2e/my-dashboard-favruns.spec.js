// /my の「お気に入り選手の出走」（T3b の2、docs/design/my-dashboard/ spec §2・plan §3）。トップの区画を題なし・☆会場の行なしで使う。
// ☆の選手の出走の行が出る・☆0は☆の付け方の案内・予測の取得の失敗はこの部品だけ失敗の表示（ほかの部品は出る）
import { test, expect } from "./fixtures.js";
import { RACER, VENUE, routePredictions, setFavorites } from "./favorite-runs-fixture.js";

const part = (page) => page.locator(".my-part", { has: page.locator(".my-part__title h2", { hasText: "お気に入り選手の出走" }) });

async function open(page) {
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".my-dashboard__title")).toBeVisible({ timeout: 20000 });
}

test("☆の選手の出走の行が出て、題と☆会場の行は出さない", async ({ page }) => {
  await setFavorites(page, [RACER], [VENUE]);
  await routePredictions(page);
  await open(page);
  await expect(part(page).locator(".favorite-runs__row").first()).toBeVisible({ timeout: 20000 });
  await expect(part(page).locator(".favorite-runs__title")).toHaveCount(0);
  await expect(part(page).locator("[data-testid='favorite-venues']")).toHaveCount(0);
  // 部品の枠の中にトップの区画の枠を重ねない（二重の枠）
  expect(await part(page).locator(".favorite-runs").evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe("0px");
  // 行が部品の幅からはみ出さない（トップの横1行の段組みのままだと、2列の時に右の部品へ重なる）
  const [partBox, rowBox] = [await part(page).boundingBox(), await part(page).locator(".favorite-runs__row").first().boundingBox()];
  expect(rowBox.x + rowBox.width).toBeLessThanOrEqual(partBox.x + partBox.width + 1);
});

test("☆0 は☆の付け方の案内", async ({ page }) => {
  await routePredictions(page);
  await open(page);
  await expect(part(page).locator(".favorite-runs__message")).toContainText("お気に入りの選手がまだいない", { timeout: 20000 });
});

test("予測の取得の失敗はこの部品だけ失敗の表示", async ({ page }) => {
  await setFavorites(page, [RACER]);
  await routePredictions(page, { abort: true });
  await open(page);
  await expect(part(page).locator(".inline-fetch-error")).toBeVisible({ timeout: 20000 });
  await expect(page.locator(".my-part .inline-fetch-error")).toHaveCount(1);
});
