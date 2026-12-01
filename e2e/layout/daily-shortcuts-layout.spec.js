// 毎日の近道の行（導線の点検 2026-12-01）。トップと /today に、好調選手・モーター・会場の傾向・今日の結果の
// 4つが既存の URL へのリンクで並び、どの幅でも高さが固定（44px）で横にはみ出さないこと
import { test, expect } from "../fixtures.js";

const EXPECTED = [
  ["好調選手", /\/winning-technique\?tab=formranking$/],
  ["モーター", /\/winning-technique\?tab=motorranking$/],
  ["会場の傾向", /\/winning-technique\?tab=venueranking$/],
  ["今日の結果", /\/races\/\d{4}-\d{2}-\d{2}$/],
];

for (const path of ["/", "/today"]) {
  test(`近道の行（${path}）: 4つが既存の URL へ、高さ固定で横にはみ出さない`, async ({ page }) => {
    await page.goto(path, { waitUntil: "domcontentloaded" });
    const row = page.getByRole("navigation", { name: "今日の近道" });
    await expect(row).toBeVisible({ timeout: 20000 });
    const links = row.getByRole("link");
    await expect(links).toHaveCount(EXPECTED.length);
    for (const [i, [label, href]] of EXPECTED.entries()) {
      await expect(links.nth(i)).toContainText(label);
      await expect(links.nth(i)).toHaveAttribute("href", href);
    }
    const width = page.viewportSize().width;
    const boxes = await links.evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { right: r.right, height: r.height, scroll: el.scrollWidth - el.clientWidth };
      }),
    );
    for (const b of boxes) {
      expect(b.height).toBeCloseTo(44, 0);
      expect(b.right).toBeLessThanOrEqual(width);
      expect(b.scroll).toBeLessThanOrEqual(1); // 文字が枠からはみ出さない
    }
  });
}

test("近道を押すと、トップの途中からでも行き先の頭から出る（ファン評価1周目 P1）", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const link = page.getByRole("navigation", { name: "今日の近道" }).getByRole("link").first();
  await expect(link).toBeVisible({ timeout: 20000 });
  await link.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await link.click();
  await expect(page).toHaveURL(/tab=formranking/);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(1);
});

test("近道で移って戻ると、押す前の位置に戻る（ファン評価2周目）・過去日の /today には出さない", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const link = page.getByRole("navigation", { name: "今日の近道" }).getByRole("link").first();
  await expect(link).toBeVisible({ timeout: 20000 });
  await link.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  expect(before).toBeGreaterThan(0);
  await link.click();
  await expect(page).toHaveURL(/tab=formranking/);
  await page.goBack();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before / 2);
  await page.goto("/today?date=2026-11-30", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".morning-digest h1")).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole("navigation", { name: "今日の近道" })).toHaveCount(0);
});
