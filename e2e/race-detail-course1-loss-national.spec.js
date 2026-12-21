// 枠別情報タブ「1号艇の1コースでの まくられ・差され」の比べる相手（全選手の1コースの全国の行、M2 オーナー承認 2026-12-10）
import { test, expect } from "./fixtures.js";
import { stubRacerScopedRuns, runDates } from "./racer-scoped-stub.js";

// レースの日（2026-09-27）は全国の集計（2025/10/31〜2026/10/30）の終わりより前なので、「?」に後の走の断りが付く
const RACE = "/race/2026-09-27-02-11";

function runs({ wins = 0, makurare = 0, sashi = 0, otherCourse = 0 }) {
  const kinds = [
    ...Array(wins).fill({ course: 1, rank1: 1, technique: "逃げ" }),
    ...Array(makurare).fill({ course: 1, rank1: 3, technique: "まくり" }),
    ...Array(sashi).fill({ course: 1, rank1: 2, technique: "差し" }),
    ...Array(otherCourse).fill({ course: 3, rank1: 1, technique: "逃げ" }),
  ];
  const dates = runDates(kinds.length);
  return kinds.map((k, i) => ({ ...k, date: dates[i], venue: 5 }));
}

async function open(page) {
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: /^枠別情報$/ }).click();
  return page.getByTestId("course1-loss");
}

test("本人の行の下に全選手の1コースの全国の行（全級のレース数と割合）を出す 375px", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await stubRacerScopedRuns(page, runs({ wins: 25, makurare: 5, sashi: 4 }));
  const card = await open(page);
  const makurare = card.getByTestId("course1-loss-national-rowMakurare");
  const sashi = card.getByTestId("course1-loss-national-rowSashi");
  await expect(makurare).toContainText("全選手の1コースのまくられ（全国）");
  await expect(sashi).toContainText("全選手の1コースの差され（全国）");
  // 全国 55,604レース中 まくり 8,761（15.76%）・差し 6,747（12.13%）を件数から1回だけ丸める
  await expect(makurare).toContainText("全級 55,604レース（16%）");
  await expect(sashi).toContainText("全級 55,604レース（12%）");
  // 頭の注の1行目は「?」の集計期間へ移した。期間の違いの断りはカードの末尾
  await expect(card).not.toContainText("本人が進入1コースで走った走");
  await expect(card.locator(".course1-loss-rows + .course1-loss-period")).toHaveCount(1);
  await card.locator("h3 .term-hint__button").click();
  const popover = page.locator(".term-hint__popover");
  await expect(popover).toContainText("本人 当社データ 2026/01/05〜2026/02/07／全国 2025/10/31〜2026/10/30");
  await expect(popover).toContainText("このレースより後の走も入っています");
  await expect(popover).toContainText("全ての級を合わせた全国の全レース");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("30走未満は本人の行だけ灰。全国の行は灰にしない", async ({ page }) => {
  await stubRacerScopedRuns(page, runs({ wins: 15, makurare: 2, sashi: 1 }));
  const card = await open(page);
  await expect(card.locator(".course1-loss-row.is-muted")).toHaveCount(2);
  await expect(card.locator(".course1-loss-national.is-muted")).toHaveCount(0);
  await expect(card.locator(".course1-loss-national")).toHaveCount(2);
});

test("1コース0走は全国の行も出さない", async ({ page }) => {
  await stubRacerScopedRuns(page, runs({ otherCourse: 5 }));
  const card = await open(page);
  await expect(card).toContainText("進入1コースで走った走はありません");
  await expect(card.locator(".course1-loss-national")).toHaveCount(0);
});
