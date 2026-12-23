// /my のレースボードの足す板: 「直前・直近」の段は「直前」（展示・スタート・水面と進入・ピットレポート）と「直近」（直近10走の着順）に分かれる（オーナー 2026-12-23）。
// 録画の日は 2026-12-05、時計 18:15 JST
import { test, expect } from "./fixtures.js";

test("足す板で、直前と直近は別の段になり、直近10走の着順は直近の下にある", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:myRace", JSON.stringify({ version: 1, scene: "myRace", items: [{ card: "myRace.meet.score" }] }));
  });
  await page.goto("/my?race=2026-12-05-12-11", { waitUntil: "domcontentloaded" });
  await page.getByRole("tablist").getByRole("button", { name: "＋ パネル" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "直前", exact: true })).toBeVisible({ timeout: 30000 });
  await expect(dialog.getByRole("heading", { name: "直近", exact: true })).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "直前・直近" })).toHaveCount(0);
  // 直近の段の次の行（部品）が直近10走の着順。直前の段にはない
  const heads = await dialog.locator("h4.my-add-sheet__group").allTextContents();
  expect(heads.indexOf("直前")).toBeGreaterThanOrEqual(0);
  expect(heads.indexOf("直近")).toBe(heads.indexOf("直前") + 1);
  const next = dialog.locator('[data-card="myRace.recent10"]');
  const y = async (loc) => (await loc.boundingBox()).y;
  expect(await y(next)).toBeGreaterThan(await y(dialog.getByRole("heading", { name: "直近", exact: true })));
});
