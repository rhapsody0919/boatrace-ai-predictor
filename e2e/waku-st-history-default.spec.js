// 枠別情報の ST考察は開いた最初から ST履歴（6艇の ST の推移の図と表）を開く（オーナー 2026-12-12「時系列のグラフはデフォルトで表示」）。
// 表は新しい順の5行だけ出し、「残りN走を見る」で残りを出す（visual-designer 12/12）。押した後は箱でなくページで読み、
// 艇を替えたら5行に戻す（ファン評価 12/12）。走の記録は録画の物を使う
import { test, expect } from "./fixtures.js";

const RACE = "2026-09-28-09-11";

test("ST履歴は押さずに開き、推移の図と新しい順の5行が出て、「残りN走を見る」で全部の行がページに出て、艇を替えると5行に戻る", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`/race/${RACE}?tab=waku`);
  const toggle = page.locator(".rsc-fold-toggle").nth(1);
  await expect(toggle).toHaveAttribute("aria-expanded", "true", { timeout: 30000 });
  await expect(page.locator(".rsc-st-trend .trc-svg")).toBeVisible({ timeout: 30000 });
  const rows = page.locator(".rsc-history tbody tr");
  await expect(rows).toHaveCount(5);
  const note = await page.locator(".rsc-fold-note", { hasText: /全\d+走/ }).innerText();
  const total = Number(note.match(/全(\d+)走/)[1]);
  expect(total, "この艇は5走より多い").toBeGreaterThan(5);
  const more = page.locator(".rsc-history-more");
  await expect(more).toHaveText(`残り${total - 5}走を見る（全${total}走） ▾`);
  expect((await more.boundingBox()).height, "押せる高さ").toBeGreaterThanOrEqual(44);
  await more.click();
  await expect(rows).toHaveCount(total);
  await expect(more).toHaveCount(0);
  // 箱の中でスクロールさせない（全部の行がページの高さに出る）
  const box = await page.locator(".rsc-history-wrapper").evaluate((el) => el.scrollHeight - el.clientHeight);
  expect(box, "箱の中のスクロールが無い").toBeLessThanOrEqual(1);
  // 艇を替えると5行に戻る
  await page.locator(".rsc-detail-chip").nth(2).click();
  await expect(rows).toHaveCount(5);
});
