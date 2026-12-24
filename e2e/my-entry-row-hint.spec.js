// /my の出走表の「行を選ぶ」シート末尾の案内文が指すパネル名は、画面に出ている「展示」のパネルの題と同じ（12/23: 「直前情報」と書いたまま、パネル名が「展示」に変わっていた）。録画にある若松9R
import { test, expect } from "./fixtures.js";

test("行を選ぶシートの案内文が、レースのタブにある展示のパネルの題を指す", async ({ page }) => {
  test.slow();
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:myRace", JSON.stringify({ version: 1, scene: "myRace", items: [{ card: "myRace.entryTable" }, { card: "myRace.before" }] }));
  });
  await page.goto("/my?race=2026-10-09-20-09", { waitUntil: "domcontentloaded" });
  const title = (await page.locator("section.my-part").nth(1).locator("h2").first().textContent()).trim();
  expect(title).toBe("展示");
  await page.locator("section.my-part").first().getByRole("button", { name: "行を選ぶ" }).click();
  await expect(page.getByRole("dialog").locator(".my-add-sheet__hint")).toContainText(`パネル「${title}」`);
});
