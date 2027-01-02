// 直前情報の今節展示: 今節の走の取得に失敗したら「今節初戦」と出さず、失敗と出す
import { test, expect } from "./fixtures.js";

test.describe.configure({ timeout: 180_000 });

const PATH = "/race/2026-09-21-05-12?tab=beforeInfo";

test("今節の走の取得に失敗したら、今節展示は「—」で、失敗の文を出す", async ({ page }) => {
  await page.route("**/rest/v1/race_entries*", (route) => {
    const url = new URL(route.request().url());
    const isMeetTrend = url.searchParams.get("select") === "race_id,boat_number" && url.searchParams.has("motor_number");
    return isMeetTrend ? route.fulfill({ status: 500, json: { message: "boom" } }) : route.fallback();
  });
  await page.goto(PATH, { waitUntil: "domcontentloaded" });
  const tab = page.locator(".race-before-info-tab");
  const row = tab.locator(".drt-table tbody tr").filter({ has: page.locator(".drt-label-full", { hasText: "今節展示" }) }).first();
  await expect(row.locator("td.drt-cell")).toHaveText(Array(6).fill("—"), { timeout: 60_000 });
  await expect(tab.getByRole("alert").first()).toBeVisible();
});
