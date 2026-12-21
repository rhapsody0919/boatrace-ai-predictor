// /my のレースボードの「スタート」「水面と進入」部品（myRace.before.start・myRace.before.water。design.md §8 の5）。
// 録画の日（2026-12-05、時計 18:15 JST）の戸田 1R。展示進入の帯は水面と進入だけが持つ（展示・スタートは持たない）
import { test, expect } from "./fixtures.js";

async function open(page, cards, testId) {
  await page.addInitScript((items) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:myRace", JSON.stringify({ version: 1, scene: "myRace", items }));
  }, cards.map((card) => ({ card })));
  await page.goto("/my?race=2026-12-05-02-01", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId(testId)).toBeVisible({ timeout: 30000 });
}

test("スタート: 平均ST（公式）・平均ST（30走）・出遅率の行と、展示のスタート隊形を出す", async ({ page }) => {
  await open(page, ["myRace.before.start"], "my-race-before-start");
  const part = page.getByTestId("my-race-before-start");
  await expect(part.locator(".drt-label-cell", { hasText: "平均ST" }).first()).toBeVisible();
  await expect(part.locator(".drt-label-cell", { hasText: "出遅率" })).toHaveCount(1);
  await expect(part.getByText("スタート展示の並び")).toBeVisible();
  await expect(part.getByText("気温")).toHaveCount(0); // 水面は別の部品
});

test("水面と進入: 気象と展示進入の帯を出し、展示の表の行は出さない", async ({ page }) => {
  await open(page, ["myRace.before.water"], "my-race-before-water");
  const part = page.getByTestId("my-race-before-water");
  await expect(part.getByText("本日の水面コンディション")).toBeVisible();
  await expect(part.locator(".drt-label-cell", { hasText: "展示進入" })).toHaveCount(1);
  await expect(part.locator(".drt-label-cell", { hasText: "展示タイム" })).toHaveCount(0);
});

test("3つを並べて足すと、展示進入の帯は水面と進入にだけある", async ({ page }) => {
  await open(page, ["myRace.before", "myRace.before.start", "myRace.before.water"], "my-race-before-water");
  await expect(page.locator(".drt-label-cell", { hasText: "展示進入" })).toHaveCount(1);
});
