// 直前情報の展示情報の表: 展示タイムの「?」に展示の前の括弧の値（過去90日の平均）の意味を書き、
// 表の下の注に「今節〜」の行の (n=) には⚠を付けない理由を書く（M2 直前、ファン評価・visual-designer の P2、12/12）
import { test, expect } from "./fixtures.js";

const RACE = "/race/2026-09-29-16-12";

test("展示タイムの「?」に括弧の値の期間と走数、注に今節の行の⚠の扱いが出る", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(RACE);
  await page.locator('.race-tabs-btn[data-tab-id="beforeInfo"]').click();
  const row = page
    .locator(".drt-table tbody tr")
    .filter({ has: page.locator(".drt-label-cell", { hasText: /^展示タイム/ }) })
    .first();
  await expect(row).toBeVisible({ timeout: 30000 });
  await row.locator(".term-hint__button").first().click();
  const pop = page.locator(".term-hint__popover");
  // 括弧の期間の細部（このレースの前の走まで・同じ日の前の走も含む）は、「?」を意味と合わせて160字に収めるため落とした（オーナー 2026-12-16「直前情報の展示タイムの「?」はA」）
  await expect(pop).toContainText("括弧は展示の前に出す過去90日平均");
  // 意味の段と本文を合わせて160字以内（hints-rule-proposal.md §4。一周・まわり足は race-before-info-hint-length.spec.js）
  const chars = async (sel) => [...(await pop.locator(`${sel} .term-hint__text`).innerText()).trim()].length;
  const total = (await chars(".term-hint__meaning")) + (await chars(".term-hint__body"));
  expect(total, `展示タイム: 意味＋本文 ${total}字`).toBeLessThanOrEqual(160);
  // 表の下の凡例は、展示情報の表の見出しの「?」へ移した（オーナー 2026-12-15「文字が多い」）。文は同じ。展示タイムの「?」を閉じてから開く
  await row.locator(".term-hint__button").first().click();
  await page.locator(".race-before-info-tab .rbi-heading .term-hint__button").first().click();
  await expect(page.locator(".term-hint__popover")).toContainText("「今節〜」の行と展示タイムの括弧の横の（N走）は平均に使った走の数で、⚠は付けません");
});
