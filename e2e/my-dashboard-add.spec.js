// /my の「部品を足す」の板（T4c-1、screens §3）。ページの末の「＋部品を足す」から開き、置いてある部品は「✓ 入っている」で選べない。
// 行を押すと「足す予定」に入り、下の帯の「決定」で部品が出て板が閉じ、my_part_add を送る（2026-12-22 に足すも下書き→決定にそろえた）。気になるレースは「＋気になる」の案内。Escape で閉じる
import { test, expect } from "./fixtures.js";

const KEY = "boatai-user:layout:my";
const opt = (page, name) => page.getByRole("dialog").getByRole("button", { name: new RegExp(name) });

async function open(page, items) {
  await page.addInitScript(({ KEY, items }) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    if (items) localStorage.setItem(KEY, JSON.stringify({ version: 1, scene: "my", items }));
    window.myEvents = [];
    window.gtag = (...args) => window.myEvents.push(args);
  }, { KEY, items });
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".my-dashboard__title")).toBeVisible({ timeout: 20000 });
}

test("板から足すと部品が出て板が閉じる。置いてある部品は選べない", async ({ page }) => {
  await open(page, null);
  await page.locator(".my-dashboard__add").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(opt(page, "締切が近いレース")).toBeDisabled();
  await expect(opt(page, "締切が近いレース")).toContainText("✓ 入っている");
  await opt(page, "お気に入り会場の今日").click();
  await expect(page.getByRole("dialog")).toBeVisible(); // 決定までは足さない
  await page.getByRole("dialog").getByRole("button", { name: "決定" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".my-part__title h2").last()).toHaveText("お気に入り会場の今日");
  await expect.poll(() => page.evaluate(() => window.myEvents.filter((e) => e[1] === "my_part_add")))
    .toEqual([["event", "my_part_add", { part_type: "my.favoriteVenuesToday", my_entry: "my_page" }]]);
});

test("気になるレースは「＋気になる」の案内。Escape で閉じる", async ({ page }) => {
  await open(page, [{ card: "my.formRanking" }]);
  await page.locator(".my-dashboard__add").click();
  await opt(page, "気になるレース").click();
  await expect(page.getByRole("dialog").getByRole("status")).toContainText("＋気になる");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("空の状態からも開ける", async ({ page }) => {
  await open(page, []);
  await page.locator(".my-dashboard__empty .my-dashboard__add").click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

// 部品の数の上限を見せない（オーナー 2026-12-17「上限24というのは不要」）。12個でもページの末の「＋ パネルを足す」は押せる
test("12個でも押せ、数の上限を見せない", async ({ page }) => {
  await open(page, Array.from({ length: 12 }, (_, i) => ({ card: "racer.courseStats", params: { racerId: 4300 + i } })));
  await expect(page.locator(".my-dashboard__add")).toBeEnabled({ timeout: 20000 });
  await expect(page.locator(".my-dashboard__add")).toHaveText("＋ パネルを足す");
});
