// /my の既定の帯の中の見本（T4c-3、screens §3「何を足せるかを物で見せる」）。帯は既定の人にだけ出るので、
// 既定に入らない部品の見本が3枚出る（既定の6つは出さない）。主語の要らない見本は「＋足す」でその場で足すと
// 既定＋1つで保存され帯が消える（my_part_add）。主語の要る見本は、足す板の☆の選びの段を開く
import { test, expect } from "./fixtures.js";

const open = async (page) => {
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:favorites:v1", JSON.stringify({ racers: [4320], venues: [12] }));
    window.myEvents = [];
    window.gtag = (...args) => window.myEvents.push(args);
  });
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".my-dashboard__sample").first()).toBeVisible({ timeout: 20000 });
};

test("帯の見本は既定に入らない部品の3枚で、既定の部品は出さない", async ({ page }) => {
  await open(page);
  await expect(page.locator(".my-dashboard__sample b")).toHaveText([
    "選手の進入コース別成績（公式）", "会場の進入コース別1着率", "お気に入り会場の今日",
  ]);
  await expect(page.locator(".my-dashboard__sample", { hasText: "締切が近いレース" })).toHaveCount(0);
});

test("主語の要らない見本から足すと既定＋1つで保存され、帯が消える", async ({ page }) => {
  await open(page);
  const before = await page.locator(".my-part").count();
  await page.locator(".my-dashboard__sample", { hasText: "お気に入り会場の今日" }).getByRole("button", { name: "＋足す" }).click();
  await expect(page.locator(".my-part")).toHaveCount(before + 1);
  await expect(page.locator(".my-dashboard__banner")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.myEvents.filter((e) => e[1] === "my_part_add")))
    .toEqual([["event", "my_part_add", { part_type: "my.favoriteVenuesToday", my_entry: "my_page" }]]);
});

test("主語の要る見本は、足す板の☆の選びの段を開き、選ぶと足せる", async ({ page }) => {
  await open(page);
  await page.locator(".my-dashboard__sample", { hasText: "選手の進入コース別成績" }).getByRole("button", { name: "＋足す" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: /4320/ })).toBeVisible();
  await dialog.getByRole("button", { name: /4320/ }).click();
  await expect(page.locator(".my-part__more").last()).toHaveAttribute("href", "/racer/4320#racer-course-section");
});
