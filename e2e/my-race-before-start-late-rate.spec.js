// /my の「スタート」部品の出遅率: 出走表が後から届いても、選手ごとの走を取り直して行を埋める（スケルトンのまま固まらない）。
// 本番（2026-12-22）で useScopedStats の effect が選手の空（または racerId の無い軽い版）のときに1回走ったきりで、出遅率が読み込み中のまま固まった
import { test, expect } from "./fixtures.js";

test("スタート: 出遅率の行が読み込み中のまま固まらない", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:myRace", JSON.stringify({ version: 1, scene: "myRace", items: [{ card: "myRace.before.start" }] }));
  });
  await page.goto("/my?race=2026-12-05-02-01", { waitUntil: "domcontentloaded" });
  const part = page.getByTestId("my-race-before-start");
  await expect(part.locator(".drt-label-cell", { hasText: "出遅率" })).toHaveCount(1, { timeout: 30000 });
  await expect(part.locator("tr", { hasText: "出遅率" }).locator(".drt-skeleton")).toHaveCount(0, { timeout: 30000 });
});
