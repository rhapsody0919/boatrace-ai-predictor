// /my の「スタート」部品は想定コース1着率の行を出さないので、その取得（直近3期・基準値）が失敗しても失敗の帯を出さない。
// 録画に無い要求（2026-12-05 戸田の基準値）は STRICT で失敗する＝その状況。レース詳細の出走表の帯は別（行を出すので出る）
import { test, expect } from "./fixtures.js";

test("スタート: 出さない行の取得が失敗しても「直近3期のコース別成績を読み込めませんでした」を出さない", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:myRace", JSON.stringify({ version: 1, scene: "myRace", items: [{ card: "myRace.before.start" }] }));
  });
  await page.goto("/my?race=2026-12-05-02-01", { waitUntil: "domcontentloaded" });
  const part = page.getByTestId("my-race-before-start");
  await expect(part.locator(".drt-label-cell", { hasText: "平均ST" }).first()).toBeVisible({ timeout: 30000 });
  await page.waitForTimeout(8000); // 基準値の取得が失敗に落ちるまで
  await expect(part.getByText("直近3期のコース別成績を読み込めませんでした")).toHaveCount(0);
});
