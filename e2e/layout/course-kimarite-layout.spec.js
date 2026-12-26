// 枠別情報タブの「コース別の決まり手」の表。6艇の表の下に出て、どの幅でも横にはみ出さない。
// 全国の値（src/data/courseTechniqueNational.js）が入っているかには依らない
import { test, expect } from "../fixtures.js";

const PATH = "/race/2026-09-27-02-11?tab=waku";

async function openCard(page) {
  await page.goto(PATH, { waitUntil: "domcontentloaded" });
  const card = page.getByTestId("course-kimarite");
  await expect(card).toBeVisible({ timeout: 30000 });
  await expect(card.locator("thead")).not.toContainText("読み込み中", { timeout: 30000 });
  return card;
}

test.describe("レイアウト: コース別の決まり手の表", () => {
  test("6艇の列がそろい、ページもカードも横にはみ出さない", async ({ page }) => {
    const card = await openCard(page);
    await expect(card.locator("thead th")).toHaveCount(6);
    await expect(card.locator("thead th").first()).toContainText("1コース");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, "ページが横にはみ出さない").toBeLessThanOrEqual(0);
    expect(await card.evaluate((e) => e.scrollWidth - e.clientWidth), "カードの中が横にはみ出さない").toBeLessThanOrEqual(0);
    // マスの中の字が隣の列へはみ出さない
    const spills = await card.locator(".ckm-box").evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).length);
    expect(spills, "マスの字が枠に収まる").toBe(0);
  });

  test("期間を切り替えると、数える日の範囲が替わる", async ({ page }) => {
    const card = await openCard(page);
    const periods = card.getByRole("group", { name: "集計の期間" });
    await expect(periods.getByRole("button", { name: "全期間" })).toHaveAttribute("aria-pressed", "true");
    await periods.getByRole("button", { name: "今期" }).click();
    await expect(periods).toContainText("2026/05/01〜2026/09/26");
  });
});
