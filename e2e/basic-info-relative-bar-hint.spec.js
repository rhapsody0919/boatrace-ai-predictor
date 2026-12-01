// 基本情報タブの6艇の中の比べの棒（当地の勝率・平均ST）の注記は、何と比べたかだけを短く出し、長さの開き方の説明は「?」の中に置く
// （意味づけ、plan.md §14「注釈は「?」へ」。取りまとめ 2026-11-30）。
import { test, expect } from "./fixtures.js";

const RACE = "/race/2026-10-09-20-09";

for (const width of [375, 1440]) {
  test(`6艇の中の比べの注記は1行で、説明は「?」の中 ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(RACE);
    await page
      .locator(".race-tabs-btn", { hasText: "基本情報" })
      .first()
      .click();
    await expect(page.getByTestId("rbit-day-median-note")).toBeVisible({
      timeout: 30000,
    });
    await page
      .locator(".rbit-chip", { hasText: /^当地$/ })
      .first()
      .click();
    const note = page.locator(".rbit-relative-note");
    await expect(note).toBeVisible();
    await expect(note).toContainText("棒の長さ＝この6艇の中の比べ");
    await expect(note).not.toContainText("差の大きさは数字で見てください");
    // 注記の文と「?」が同じ行に並ぶ（375px で「?」だけが次の行に落ちない）
    const hint = note.locator(".term-hint__button");
    const [noteBox, hintBox] = [
      await note.boundingBox(),
      await hint.boundingBox(),
    ];
    expect(hintBox.y).toBeLessThan(noteBox.y + noteBox.height / 2 + 4);
    await hint.click();
    await expect(page.locator(".term-hint__popover")).toContainText(
      "差の大きさは数字で見てください",
    );
    // 平均ST の棒は向きが逆（小さいほど長い）なので、「?」に書く（「最低〜最高」を逆に読まないよう）
    await expect(page.locator(".term-hint__popover")).toContainText(
      "平均STは小さい（早い）ほど長い棒です",
    );
  });
}
