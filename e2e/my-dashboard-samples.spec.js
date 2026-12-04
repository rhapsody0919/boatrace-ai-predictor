// /my の既定の帯の中の見本（T4c-3、screens §3「何を足せるかを物で見せる」）。帯は既定の人にだけ出るので、
// 既定に入らない部品の見本が出る（既定の6つは出さない）。主語の要る見本は「お気に入りから選ぶ ›」で、
// 足す板の☆の選びの段を開き、選ぶと足せる。中身の無い部品（お気に入り会場の今日）は見本に出さない
import { test, expect } from "./fixtures.js";

const open = async (page) => {
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:favorites:v1", JSON.stringify({ racers: [4320], venues: [12] }));
  });
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".my-dashboard__sample").first()).toBeVisible({ timeout: 20000 });
};

test("帯の見本は既定に入らない部品で、既定の部品と中身の無い部品は出さない", async ({ page }) => {
  await open(page);
  await expect(page.locator(".my-dashboard__sample b")).toHaveText(["選手の進入コース別成績（公式）", "会場の進入コース別1着率"]);
  await expect(page.locator(".my-dashboard__sample", { hasText: "締切が近いレース" })).toHaveCount(0);
  await expect(page.locator(".my-dashboard__sample", { hasText: "お気に入り会場の今日" })).toHaveCount(0);
});

test("主語の要る見本は、足す板の☆の選びの段を開き、選ぶと足せる", async ({ page }) => {
  await open(page);
  await page.locator(".my-dashboard__sample", { hasText: "選手の進入コース別成績" }).getByRole("button", { name: /お気に入りから選ぶ/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: /4320/ })).toBeVisible();
  await dialog.getByRole("button", { name: /4320/ }).click();
  await expect(page.locator(".my-part__more").last()).toHaveAttribute("href", "/racer/4320#racer-course-section");
});
