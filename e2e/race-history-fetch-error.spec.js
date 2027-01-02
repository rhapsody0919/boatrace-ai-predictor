// 今節タブ・基本情報の出走履歴は、取得に失敗したら「データがありません」と出さず、失敗と出す
import { test, expect } from "./fixtures.js";

test.describe.configure({ timeout: 180_000 });

const RACE = "/race/2026-09-23-09-12";
const fail = (page, pattern) =>
  page.route(pattern, (route) => route.fulfill({ status: 500, json: { message: "boom" } }));
const openTab = async (page, label) => {
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: label }).first().click();
};

test("今節タブ: 節の取得に失敗したら、空の文でなく失敗の文を出す", async ({ page }) => {
  await fail(page, "**/rest/v1/motor_pretest_stats*");
  await openTab(page, "今節");
  const tab = page.locator(".race-meet-tab");
  await expect(tab.locator(".inline-fetch-error").first()).toBeVisible({ timeout: 30000 });
  await expect(tab.locator("p.rmt-empty")).toHaveCount(0);
});

test("今節タブ: 選んだ選手の履歴の取得に失敗したら、空の文でなく失敗の文を出す", async ({ page }) => {
  await fail(page, "**/rest/v1/rpc/get_racer_scoped_race_rows*");
  await openTab(page, "今節");
  const card = page.locator(".race-meet-tab .rmt-card").last();
  await expect(card.locator(".inline-fetch-error")).toBeVisible({ timeout: 30000 });
  await expect(card.locator("p.rmt-empty")).toHaveCount(0);
});

test("基本情報タブ: 開いた艇の出走履歴の取得に失敗したら、空の表示でなく失敗の文を出す", async ({ page }) => {
  await fail(page, "**/rest/v1/rpc/get_racer_scoped_race_rows*");
  await openTab(page, "基本情報");
  await page.locator(".rbit-bar-row").first().click();
  const panel = page.locator(".rbit-expanded");
  await expect(panel.locator(".inline-fetch-error")).toBeVisible({ timeout: 30000 });
  await expect(panel.locator(".rbit-expanded-empty")).toHaveCount(0);
});
