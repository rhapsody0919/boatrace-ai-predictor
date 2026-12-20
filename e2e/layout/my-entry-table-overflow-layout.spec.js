// /my のレースボードに出走表を置いても、ページの横幅が画面の幅を超えない（読み上げの隠し文字が表の右の列の位置でページを押し広げ、スマホで右に余白が出た。オーナー 2026-12-20）。
// 録画にある若松9R（e2e/my-race-entry-table.spec.js と同じ）。出走表は横に送れる枠の中で、枠の外へは出ない
import { test, expect } from "../fixtures.js";
import { OVERFLOW_TOLERANCE_PX } from "./helpers.js";

const KEY = "boatai-user:layout:myRace";

test("出走表を置いたレースボードは、ページが画面の幅より広がらない", async ({ page }) => {
  await page.addInitScript((k) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem(k, JSON.stringify({ version: 1, scene: "myRace", items: [{ card: "myRace.entryTable" }] }));
  }, KEY);
  await page.goto("/my?race=2026-10-09-20-09", { waitUntil: "domcontentloaded" });
  // 色の順位が付いた後（読み上げの隠し文字が出た後）に測る
  await expect(page.locator(".my-entry-table__sr").first()).toBeAttached({ timeout: 20000 });
  const { sw, cw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(sw).toBeLessThanOrEqual(cw + OVERFLOW_TOLERANCE_PX);
});
