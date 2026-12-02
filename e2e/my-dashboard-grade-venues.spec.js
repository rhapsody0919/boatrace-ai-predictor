// /my の「今日の SG・G1」「今日の開催」（T3c の1、オーナー 2026-12-02 の既定6つの新しい2部品）。
// 保存した並びに入れると、SG・G1 の行か0件の文、24会場の一覧が出る（失敗の表示は出ない）
import { test, expect } from "./fixtures.js";

const KEY = "boatai-user:layout:my";
const part = (page, name) => page.locator(".my-part", { has: page.locator(".my-part__title h2", { hasText: name }) });

test("今日の SG・G1 と今日の開催が中身を出す", async ({ page }) => {
  await page.addInitScript((KEY) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem(KEY, JSON.stringify({ version: 1, scene: "my", items: [{ card: "my.gradeRacesToday" }, { card: "my.venuesToday" }] }));
  }, KEY);
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(part(page, "今日の SG・G1").locator(".favorite-runs__alt, .my-part-zero").first()).toBeVisible({ timeout: 20000 });
  await expect(part(page, "今日の開催").locator(".venue-grid-card--open, .venue-grid-card--closed")).toHaveCount(24, { timeout: 20000 });
  await expect(page.locator(".my-part .inline-fetch-error")).toHaveCount(0);
});
