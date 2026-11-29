// 枠別情報の6艇の「枠のコースで走った直近10走」の着順の図（R-33）。
// 各艇の行に今日の枠と同じコースの直近10走の着順が古い順に並び、升を押すとその走が下に1行で出る。走の記録は録画の物を使う
import { test, expect } from "./fixtures.js";

const RACE = "2026-09-28-09-11";

async function openCard(page) {
  await page.goto(`/race/${RACE}?tab=waku`);
  const card = page.locator(".wrrs");
  await expect(card.locator(".wrrs-cell:not(.is-empty)").first()).toBeVisible({
    timeout: 30000,
  });
  return card;
}

test("6艇が艇番の順に1行ずつ並び、行ごとに10升と最も古い走の月日が出る", async ({
  page,
}) => {
  const card = await openCard(page);
  const rows = card.locator(".wrrs-row");
  await expect(rows).toHaveCount(6);
  for (let i = 0; i < 6; i += 1) {
    const row = rows.nth(i);
    await expect(row).toHaveAttribute("data-boat", String(i + 1));
    await expect(row.locator(".wrrs-cell")).toHaveCount(10);
    const first = await row
      .locator(".wrrs-cell:not(.is-empty)")
      .first()
      .getAttribute("data-race-id");
    const md = `${Number(first.slice(5, 7))}/${Number(first.slice(8, 10))}`;
    await expect(row.locator(".wrrs-n")).toHaveText(`${md}〜`);
  }
});

test("升は古い順に並び、表示中のレースより前の走だけ", async ({ page }) => {
  const card = await openCard(page);
  const ids = await card
    .locator(".wrrs-row[data-boat='3'] .wrrs-cell:not(.is-empty)")
    .evaluateAll((els) => els.map((e) => e.dataset.raceId));
  expect(ids.length).toBeGreaterThan(0);
  expect([...ids].sort()).toEqual(ids);
  for (const id of ids) expect(id < RACE).toBe(true);
  // 3号艇の走は全て3コース
  const cell = card
    .locator(".wrrs-row[data-boat='3'] .wrrs-cell:not(.is-empty)")
    .last();
  await cell.click();
  await expect(cell).toHaveAttribute("aria-pressed", "true");
  await expect(card.locator(".wrrs-detail .rrb-detail")).toContainText(
    "3コース",
  );
});

test("押した升をもう一度押すと下の1行が消える", async ({ page }) => {
  const card = await openCard(page);
  const cell = card
    .locator(".wrrs-row[data-boat='1'] .wrrs-cell:not(.is-empty)")
    .last();
  await cell.click();
  await expect(card.locator(".wrrs-detail")).toBeVisible();
  await cell.click();
  await expect(card.locator(".wrrs-detail")).toHaveCount(0);
  await expect(card.locator(".wrrs-hint")).toBeVisible();
});
