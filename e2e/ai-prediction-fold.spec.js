import { test, expect } from "./fixtures.js";

// /ai-prediction の作り直し（オーナー承認 2026-12-18）の1本目: 統計の長い節（公開前の検証・回収率・できないこと）は閉じた状態で出す。
// 閉じていても中の文は DOM にあり（検索・読み上げ・ボット向けが同じ）、見出しは h2 のまま。押すと開き、結果を保証しない断りは常に見える
test.describe.configure({ timeout: 120_000 });

const FOLDS = [
  ["backtest", "公開前の検証（過去のデータ）", "アラートが付いた艇が実際に3着以内に入った件数"],
  ["roi", "回収率について", "この AI予想に従った場合の回収率は、測っていません"],
  ["limits", "できないこと", "外れます"],
];

for (const width of [375, 1440]) {
  test(`${width}px: 検証・回収率・できないことは閉じていて、押すと開く。中の文は閉じていても DOM にある`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
    await page.goto("/ai-prediction");
    await expect(page.getByRole("heading", { level: 1, name: "AI予想の仕組みと成績" })).toBeVisible({ timeout: 30000 });
    for (const [id, title, text] of FOLDS) {
      const fold = page.locator(`details#${id}`);
      await expect(fold, `${id} は閉じている`).not.toHaveAttribute("open", "");
      await expect(fold.getByRole("heading", { level: 2, name: title })).toBeVisible();
      await expect(fold.getByText(text).first(), `${id} の中の文は DOM にある`).toBeAttached();
      await expect(fold.getByText(text).first(), `${id} の中の文は閉じていると見えない`).toBeHidden();
      const box = await fold.locator("summary").boundingBox();
      expect(box.height, `${id} の押せる高さは44px以上`).toBeGreaterThanOrEqual(44);
      await fold.locator("summary").click();
      await expect(fold).toHaveAttribute("open", "");
      await expect(fold.getByText(text).first()).toBeVisible();
    }
    // 結果を保証しない断りと20歳以上の断りは、畳まれない所にも出ている
    await expect(page.locator("main.ai-pred > .ai-pred__notice").first()).toContainText("結果を保証するものではありません");
    await expect(page.locator("main.ai-pred > .ai-pred__notice").first()).toContainText("20歳以上");
  });
}
