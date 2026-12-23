// /my の「＋パネルを足す」の入口と知らせ（T4c-1・T4c-3 のファン評価 P2）。上の「＋ パネル」は1画面目にある。
// 足すは行を押して「決定」（2026-12-22 に下書き→決定にそろえた）。決定の知らせ「ボードを変えた（足す 1）」の後、足したパネルへ自動で動く（元の「見る」の代わり）。気になるレースの行は「レース詳細から ›」で、案内はその行のすぐ下。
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

test("上の「＋ パネル」は1画面目にあり、足して決定すると「足す 1」の知らせと、そのパネルへの自動の移動が出る", async ({ page }) => {
  await open(page);
  const top = page.locator(".my-dashboard__add-top");
  expect((await top.boundingBox()).y).toBeLessThan(812);
  await top.click();
  await page.getByRole("dialog").locator("[data-card='my.favoriteVenuesToday']").click();
  await page.getByRole("dialog").getByRole("button", { name: "決定" }).click();
  await expect(page.getByRole("status").filter({ hasText: "足す 1" })).toBeVisible();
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
