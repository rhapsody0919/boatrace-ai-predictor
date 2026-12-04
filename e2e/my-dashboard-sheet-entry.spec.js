// /my の「＋パネルを足す」の入口と知らせ（T4c-1・T4c-3 のファン評価 P2）。上の「＋ パネル」は1画面目にある。
// 足すと「◯◯を足した」と「見る」が出る。気になるレースの行は「レース詳細から ›」で、案内はその行のすぐ下。
// 上限の知らせは板の中に出る（トーストは板の下に隠れた）
import { test, expect } from "./fixtures.js";

const KEY = "boatai-user:layout:my";

async function open(page, items = null) {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(({ KEY, items }) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    if (items) localStorage.setItem(KEY, JSON.stringify({ version: 1, scene: "my", items }));
  }, { KEY, items });
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".my-dashboard__add-top")).toBeVisible({ timeout: 20000 });
}

test("上の「＋ パネル」は1画面目にあり、足すと「◯◯を足した」と「見る」でそのパネルへ動く", async ({ page }) => {
  await open(page);
  const top = page.locator(".my-dashboard__add-top");
  expect((await top.boundingBox()).y).toBeLessThan(812);
  await top.click();
  await page.getByRole("dialog").locator("[data-card='my.favoriteVenuesToday']").click();
  const toast = page.getByText("お気に入り会場の今日を足した");
  await expect(toast).toBeVisible();
  await page.locator(".app-toast-action").click();
  await expect(page.locator(".my-part", { hasText: "お気に入り会場の今日" })).toBeInViewport();
});

test("気になるレースの行は「レース詳細から ›」で、押すと案内がその行のすぐ下に出る", async ({ page }) => {
  await open(page);
  await page.locator(".my-dashboard__add-top").click();
  const row = page.getByRole("dialog").locator("[data-card='race.pins']");
  await expect(row).toContainText("レース詳細から ›");
  await row.click();
  const hint = page.getByRole("dialog").getByRole("status");
  await expect(hint).toContainText("レース詳細の「＋気になる」");
  await expect(hint.getByRole("link", { name: "今日のレースを探す ›" })).toHaveAttribute("href", "/");
  expect(await row.evaluate((el) => el.nextElementSibling?.getAttribute("role"))).toBe("status");
});

test("保存に知らない部品が混ざって上限に当たると、上限の知らせが板の中に出る", async ({ page }) => {
  const cards = ["my.upcomingDeadline", "my.todayInCaution", "my.gradeRacesToday", "my.favoriteRuns", "my.formRanking", "my.venuesToday", "my.favoriteVenuesToday"];
  const items = [...cards.map((card) => ({ card })), ...[1, 2, 3, 4].map((venueCode) => ({ card: "venue.courseFirstRate", params: { venueCode } })), { card: "future.unknownPart" }];
  await open(page, items);
  await page.locator(".my-dashboard__add-top").click();
  await page.getByRole("dialog").locator("[data-card='venue.courseFirstRate']").click();
  await page.getByRole("dialog").getByRole("button", { name: /住之江/ }).click();
  await expect(page.getByRole("dialog").getByRole("status")).toHaveText("12個まで。1つ外すと足せる");
});

test("12個でも上の「＋ パネル」は押せ、板の頭に上限の知らせが出る", async ({ page }) => {
  const cards = ["my.upcomingDeadline", "my.todayInCaution", "my.gradeRacesToday", "my.favoriteRuns", "my.formRanking", "my.venuesToday", "my.favoriteVenuesToday"];
  const items = [...cards.map((card) => ({ card })), ...[1, 2, 3, 4, 5].map((venueCode) => ({ card: "venue.courseFirstRate", params: { venueCode } }))];
  await open(page, items);
  await expect(page.locator(".my-dashboard__add-top")).toBeEnabled();
  await page.locator(".my-dashboard__add-top").click();
  await expect(page.getByRole("dialog").getByRole("status")).toHaveText("12個まで。1つ外すと足せる");
});
