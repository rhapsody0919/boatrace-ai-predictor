import { test, expect } from "./fixtures.js";

// 選手一覧から「スタートの速さランキング」（/racers/st-ranking）への導線
const racers = [{
  racer_id: 4000, name: "試験選手", branch: "東京", birth_date: "1990-01-01",
  registration_period: "100期", hometown: "東京都", height_cm: 170, weight_kg: 52,
}];

test("選手一覧の見出しの下にランキングへのリンクがある", async ({ page }) => {
  await page.route("**/rest/v1/racer_profiles?*", (route) => route.fulfill({ json: racers }));
  await page.route("**/rest/v1/racer_grade_cache?*", (route) => route.fulfill({ json: { data: [] } }));
  await page.goto("/racers");
  const link = page.getByRole("link", { name: /スタートの速さランキングを見る/ });
  await expect(link).toHaveAttribute("href", "/racers/st-ranking");
});
