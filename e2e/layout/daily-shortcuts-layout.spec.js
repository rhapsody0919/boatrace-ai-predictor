// 毎日の近道の行（導線の点検 2026-12-01）。トップ（締切が近いレースの直下）と /today に、勝率の変化・モーター・今日の会場成績・今日の結果の
// 4つが既存の URL へのリンクで並び、どの幅でも高さが固定（44px）で横にはみ出さないこと
import { test, expect } from "../fixtures.js";

const EXPECTED = [
  ["勝率の変化", /\/winning-technique\?tab=formranking$/],
  ["モーター", /\/winning-technique\?tab=motorranking$/],
  ["今日の会場成績", /\/winning-technique\?tab=venueranking$/],
  ["今日の結果", /\/races\/\d{4}-\d{2}-\d{2}#date-results-title$/],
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
  // 行を画面の頭（ヘッダーの下）まで送ってから押す（ページの途中から押す場面）
  await link.evaluate((el) => {
    const header = document.querySelector(".app-header")?.getBoundingClientRect().height ?? 0;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - header - 10 });
  });
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await link.click();
  await expect(page).toHaveURL(/tab=formranking/);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(1);
});

test("近道で移って戻ると、押す前の位置に戻る（ファン評価2周目）・過去日の /today には出さない", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const link = page.getByRole("navigation", { name: "今日の近道" }).getByRole("link").first();
  await expect(link).toBeVisible({ timeout: 20000 });
  // 行を画面の頭（ヘッダーの下）まで送ってから押す（ページの途中から押す場面）
  await link.evaluate((el) => {
    const header = document.querySelector(".app-header")?.getBoundingClientRect().height ?? 0;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - header - 10 });
  });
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

test("トップでは締切が近いレースの直下・案内の欄より上に置く（オーナー 12/1）", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const row = page.getByRole("navigation", { name: "今日の近道" });
  await expect(row).toBeVisible({ timeout: 20000 });
  const order = await row.evaluate((el) => {
    const board = document.querySelector(".home-today-board");
    return board ? Boolean(el.compareDocumentPosition(board) & Node.DOCUMENT_POSITION_FOLLOWING) : null;
  });
  expect(order, "近道の行が案内・会場の一覧の包みより前").toBe(true);
});

test("「今日の結果」の行き先（#date-results-title）は、表が出たら見出しの位置に着く", async ({ page }) => {
  test.setTimeout(120000);
  await page.goto("/races/2026-10-16#date-results-title", { waitUntil: "domcontentloaded" });
  const heading = page.getByRole("heading", { name: "全場のレース結果・配当" });
  await expect(heading).toBeVisible({ timeout: 30000 });
  await expect
    .poll(() =>
      heading.evaluate((el) => {
        const header = document.querySelector(".app-header")?.getBoundingClientRect().bottom ?? 0;
        const top = el.getBoundingClientRect().top;
        return top >= header - 1 && top <= header + 80;
      }),
    )
    .toBe(true);
});
