// 枠別情報タブの「選手のコース別成績」の説明を「?」へ移した（オーナー 2026-12-15 の「文字が多い」）。
// 画面に残すのは骨子（期間・母数）、操作の案内と数え方の定義は「?」を開いて読む
import { test, expect } from "./fixtures.js";

const RACE = "/race/2026-10-09-20-09?tab=waku";

test("選手の説明は骨子だけが画面に出て、操作の案内は「?」を開くと読める", async ({ page }) => {
  await page.goto(RACE);
  const note = page.locator(".rwit-note").first();
  await expect(note).toBeVisible({ timeout: 30000 });
  await expect(note).toContainText("このレースより前の走で集計します");
  await expect(note).not.toContainText("折りたたみ");
  await expect(note).not.toContainText("直近10走");
  await note.locator(".term-hint__button").click();
  const pop = page.locator(".term-hint__popover");
  await expect(pop).toContainText("直近10走の着順が開きます");
  await expect(pop).toContainText("折りたたみ");
  await expect(pop).toContainText("このレースの日から数えます");
});

test("6艇表の注は骨子だけが画面に出て、閾値・定義は「?」を開くと読める", async ({ page }) => {
  await page.goto(RACE);
  const notes = page.locator(".six-boat-course-notes p");
  await expect(notes.first()).toBeVisible({ timeout: 30000 });
  await expect(notes).toHaveCount(2);
  const sample = notes.first();
  // 10走未満も率は出す（灰の字・走数つき。オーナー 2026-12-20）ので「率も出しません」は無い。差は出さない
  await expect(sample).toContainText("率を灰色にして差を出しません");
  await expect(sample).not.toContainText("率も出しません");
  await expect(sample).not.toContainText("67走未満");
  await sample.locator(".term-hint__button").click();
  await expect(page.locator(".term-hint__popover")).toContainText("1コース10・2〜4コース30・5コース42・6コース67走未満");
  await page.keyboard.press("Escape");
  const period = notes.nth(1);
  await expect(period).toContainText("公開済みの新しい3つ");
  await expect(period).toContainText("行を選ぶと、その選手のコース別成績に切り替わります");
  await expect(period).not.toContainText("選手ページの直近3期と同じ値");
  await period.locator(".term-hint__button").click();
  await expect(page.locator(".term-hint__popover")).toContainText("選手ページの直近3期と同じ値");
});
