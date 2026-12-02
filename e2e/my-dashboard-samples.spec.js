// /my の既定の帯の中の見本（T4c-3、screens §3「何を足せるかを物で見せる」）。まだ入っていない部品の見本が出て、
// 「＋足す」でその場で足すと既定＋1つで保存され、帯が消える（my_part_add）
import { test, expect } from "./fixtures.js";

test("帯の見本から足すと既定＋1つで保存され、帯が消える", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    window.myEvents = [];
    window.gtag = (...args) => window.myEvents.push(args);
  });
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  const sample = page.locator(".my-dashboard__sample", { hasText: "お気に入り会場の今日" });
  await expect(sample).toBeVisible({ timeout: 20000 });
  await expect(page.locator(".my-dashboard__sample", { hasText: "締切が近いレース" })).toHaveCount(0); // 入っている部品は出さない
  const before = await page.locator(".my-part").count();
  await sample.getByRole("button", { name: "＋足す" }).click();
  await expect(page.locator(".my-part")).toHaveCount(before + 1);
  await expect(page.locator(".my-dashboard__banner")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.myEvents.filter((e) => e[1] === "my_part_add")))
    .toEqual([["event", "my_part_add", { part_type: "my.favoriteVenuesToday", my_entry: "my_page" }]]);
});
