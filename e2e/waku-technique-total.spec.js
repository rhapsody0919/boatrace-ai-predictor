import { test, expect } from "./fixtures.js";

// G1 束3（plan.md §14「値・母数と期間」）: 枠別情報の「決まり手傾向（全艇・直近90日）」は割合だけで、
// 何レースの割合かが無かった。母数（1着の決まり手が付いたレースの数）を1行で出す
test("決まり手傾向に割合の母数（レース数）が出る（G1 束3）", async ({ page }) => {
  await page.goto("/race/2026-09-29-16-12");
  await page.locator(".race-tabs-btn", { hasText: "枠別情報" }).click();
  const card = page
    .locator(".rwit-card")
    .filter({
      has: page.locator(".rwit-card-title", { hasText: "決まり手傾向" }),
    })
    .first();
  await expect(card.locator(".rwit-tech-row").first()).toBeVisible({
    timeout: 30000,
  });
  const total = card.getByText(/この会場の1着 [\d,]+レースの決まり手/);
  await expect(total).toBeVisible();
  const n = Number(
    (await total.innerText()).match(/この会場の1着 ([\d,]+)レース/)[1].replace(/,/g, ""),
  );
  expect(n).toBeGreaterThan(0);
});
