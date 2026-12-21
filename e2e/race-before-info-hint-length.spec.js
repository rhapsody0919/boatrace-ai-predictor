// 直前情報の展示の行（一周・まわり足）の「?」は、意味の段と本文を合わせて160字以内（hints-rule-proposal.md §4「計160字まで。超えたら文を削る」）。
// #4981 で差の説明を1文足して一周 166・まわり足 174字になったのを縮めた（2026-12-16）。展示タイムはオーナーの回答（案A）で次の PR が縮める
import { test, expect } from "./fixtures.js";

// オリジナル展示（一周・まわり足・直線）がそろう録画のレース（race-before-info-tiers.spec.js と同じ）
const RACE = "/race/2026-09-29-16-12";
const LIMIT = 160;

const labelCell = (table, label) =>
  table
    .locator("tbody tr")
    .locator(".drt-label-cell")
    .filter({ hasText: new RegExp(`^${label}`) })
    .first();

test("一周・まわり足の「?」は意味の段と本文を合わせて160字以内", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(RACE);
  await page.locator('.race-tabs-btn[data-tab-id="beforeInfo"]').click();
  const table = page.locator(".drt-table").first();
  await expect(table.locator("tbody tr")).toHaveCount(18, { timeout: 30000 });

  const popover = page.locator(".term-hint__popover");
  for (const label of ["一周", "まわり足"]) {
    await labelCell(table, label).locator(".term-hint__button").click();
    const meaning = popover.locator(".term-hint__meaning .term-hint__text");
    const body = popover.locator(".term-hint__body .term-hint__text");
    // 段が無いと0字で通ってしまうので、両方の段が出ていることを先に見る
    await expect(meaning, label).toBeVisible();
    await expect(body, label).toBeVisible();
    const chars = (s) => [...s.trim()].length;
    const total = chars(await meaning.innerText()) + chars(await body.innerText());
    expect(total, `${label}: 意味＋本文 ${total}字`).toBeLessThanOrEqual(LIMIT);
    await labelCell(table, label).locator(".term-hint__button").click();
    await expect(popover).toHaveCount(0);
  }
});
