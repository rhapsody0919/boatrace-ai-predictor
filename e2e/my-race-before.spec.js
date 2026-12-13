// /my のレースボード「直前情報」部品（R1c）。録画の日（2026-12-05、時計 18:15 JST）。住之江 12R の直前情報は録画に無い（本番に繋がず足せない）ので、取りが録画にある戸田 1R で値を見る。展示前の文は verify-my-race-before-rows の exhibited で固定
import { test, expect } from "./fixtures.js";

async function open(page, raceId) {
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto(`/my?race=${raceId}`, { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("my-race-before")).toBeVisible({ timeout: 20000 });
}

test("終わった 戸田 1R は展示タイムを出し、最速の艇に「最速」の印が付く（展示前の文は出ない）", async ({ page }) => {
  await open(page, "2026-12-05-02-01");
  const part = page.getByTestId("my-race-before");
  await expect(part).not.toContainText("展示前");
  await expect(part.locator("tbody tr")).toHaveCount(6);
  await expect(part.locator(".my-before__mark").first()).toHaveText("最速");
});
