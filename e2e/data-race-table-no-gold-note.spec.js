import { test, expect } from "./fixtures.js";

/**
 * データ出走表の見出しの「?」は、金の枠を付けない行を名指しする（M 規則2、オーナー 2026-12-07。ファン評価 12/8 の P2:
 * 「金の枠は最も良い値」とだけ書くと、公式のモーター2連率の最大に金が無いのを不具合と読む）。録画にある戸田11R。
 */
test("見出しの「?」に、金の枠を付けない4つの行とその理由がある", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/race/2026-09-27-02-11");
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  await expect(page.locator(".drt-table")).toBeVisible({ timeout: 30000 });
  await page.locator(".drt-title .term-hint__button").click();
  await expect(page.locator(".term-hint__popover")).toContainText(
    "想定コース1着率・勝率の変化・回収率・公式のモーター2連率は、着順との関係を確かめて差が出なかったので金の枠を付けません",
  );
});
