import { test, expect } from "./fixtures.js";

/**
 * 金の枠の凡例と「?」は、金が「効き目を確かめた行だけ」に付くと書く（オーナー 2026-12-14。
 * 決まりは docs/reference/design-system.md の表とグラフ 3、検証は docs/design/gold-best-of-six/）。
 * 「6艇の中で最も良い値」とだけ書くと、金の無い行を不具合と読み、確かめた行だけという良さも伝わらない。
 * 直前情報の表の見出しの「?」・今節タブ「6艇の今節」の「?」・データ出走表の見出しの「?」の3か所。録画にあるレース。
 */
const VERIFIED = "艇番から見込む1着の率を上回ると";

test.use({ viewport: { width: 390, height: 844 } });

test("直前情報の金の凡例は、確かめた行だけに付けることと、付かない行の理由を書く", async ({ page }) => {
  test.slow();
  await page.goto("/race/2026-10-14-22-12?tab=beforeInfo", { waitUntil: "domcontentloaded" });
  // 凡例は表の下の段落から、展示情報の表の見出しの「?」へ移した（オーナー 2026-12-15「文字が多い」）。文は同じ
  await page.locator(".race-before-info-tab .rbi-heading .term-hint__button").first().click({ timeout: 60000 });
  const legend = page.locator(".term-hint__popover");
  await expect(legend).toContainText("金の枠は6艇の中で最も良い値");
  await expect(legend).toContainText(`${VERIFIED}確かめた行にだけ付けます`);
  await expect(legend).toContainText("今節のまわり足・直線の行にも付けません。どちらも確かめましたが金の基準に届かないためです");
  await expect(legend).toContainText("測る会場が少なく確かめられていないので付けません");
});

test("今節タブ「6艇の今節」の「?」は、確かめた行だけに金を付けると書く", async ({ page }) => {
  await page.goto("/race/2026-09-25-01-07");
  await page.locator(".race-tabs-btn", { hasText: "今節" }).click();
  await expect(page.locator(".rmt-compare tbody tr").first()).toBeVisible({ timeout: 30000 });
  await page.locator(".rmt-card-title").first().locator(".term-hint__button").click();
  const pop = page.locator(".term-hint__popover");
  await expect(pop).toContainText("金の枠は6艇の中で最も良い値");
  await expect(pop).toContainText(`${VERIFIED}確かめた行にだけ付けます`);
});

test("データ出走表の見出しの「?」は、確かめた行だけに金を付けると書き、「有利を示すものではない」と打ち消さない", async ({
  page,
}) => {
  await page.goto("/race/2026-09-27-02-11");
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  await expect(page.locator(".drt-table")).toBeVisible({ timeout: 30000 });
  await page.locator(".drt-title .term-hint__button").click();
  const pop = page.locator(".term-hint__popover");
  await expect(pop).toContainText(`${VERIFIED}当社の過去データで確かめた行だけです`);
  await expect(pop).not.toContainText("有利を示すものではありません");
});
