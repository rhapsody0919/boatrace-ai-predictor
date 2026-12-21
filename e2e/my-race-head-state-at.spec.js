// /my のレースの札: 「HH:MM 時点」と更新は状態の札（展示前等）と1つのまとまりに置き、更新のボタンは「状態を更新」と書く。
// 時点が見出しの行全体（下の部品の直前情報等を含む）に付いて読めないように（ファン評価 P2）。録画の日は 2026-12-05、時計 18:15 JST
import { test, expect } from "./fixtures.js";

test("時点と更新は状態の札と1つのまとまりで、更新のボタンは状態を更新と書く", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto("/my?race=2026-12-05-12-11", { waitUntil: "domcontentloaded" });
  const head = page.getByTestId("my-race-head");
  const state = head.locator(".my-race-head__state");
  await expect(state.locator(".my-race-head__tag")).toBeVisible({ timeout: 20000 });
  await expect(state.locator(".my-race-head__tag-at")).toHaveText("18:15 時点");
  await expect(state.getByRole("button", { name: "状態を更新", exact: true })).toBeVisible();
});
