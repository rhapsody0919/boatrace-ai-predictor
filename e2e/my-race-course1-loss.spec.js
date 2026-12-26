// /my の部品「1号艇の1コースでの まくられ・差され」（BOA-1331、spec §1.8）。枠別情報タブから外すので、同じ部品を使う /my で確かめる
// （枠別情報タブのカードはコース別の決まり手の表と重なるので外す、オーナー 2026-12-26）
import { test, expect } from "./fixtures.js";
import { stubRacerScopedRuns, runDates } from "./racer-scoped-stub.js";
import { openMyCourse1Loss, gotoMyCourse1Loss } from "./my-race-course1-loss-open.js";

const RACE = "2026-09-27-02-11";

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

const open = (page) => openMyCourse1Loss(page, RACE);

test("1コース34走: まくられ・差されを件数と割合で出し、注記と期間は「?」に入れる 375px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await stubRacerScopedRuns(page, runs({ wins: 25, makurare: 5, sashi: 4 }));
  const card = await open(page);
  await expect(card).toContainText("1号艇の1コースでの まくられ・差され");
  for (const value of ["34走中5走", "15%", "34走中4走", "12%"]) {
    await expect(card).toContainText(value);
  }
  await expect(card.locator(".course1-loss-row.is-muted")).toHaveCount(0);
  await expect(card.locator("[translate=no]")).toBeVisible();
  // 「上の表」の無い /my では期間の違いの断りを出さない。日付の範囲と分母の注意は見出しの「?」の中
  await expect(card.locator(".course1-loss-period")).toBeHidden();
  await expect(card).not.toContainText("2026/01/05〜2026/02/07");
  await expect(card).not.toContainText("※割合の分母");
  const hint = card.locator("h3 .term-hint__button");
  await hint.click();
  const popover = page.locator(".term-hint__popover");
  await expect(popover).toContainText("2026/01/05〜2026/02/07");
  await expect(popover).toContainText("分母は1コースで走った全ての走");
  await hint.click();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
});

// 30走未満も率と走数を出す（plan.md §14、G1 束13。以前は件数だけで割合を隠していた）
test("1コース18走: 30走未満も件数と割合を出す", async ({ page }) => {
  await stubRacerScopedRuns(page, runs({ wins: 15, makurare: 2, sashi: 1 }));
  const card = await open(page);
  await expect(card).toContainText("18走中2走（11%）");
  await expect(card).toContainText("18走中1走（6%）");
  // 30走未満は6艇の表の走数の少ない艇と同じ灰（ファン評価1周目 P2）
  await expect(card.locator(".course1-loss-row.is-muted")).toHaveCount(2);
  await expect(card).not.toContainText("割合は出しません");
});

test("1コース0走: 走が無いことの1文だけ", async ({ page }) => {
  await stubRacerScopedRuns(page, runs({ otherCourse: 5 }));
  const card = await open(page);
  await expect(card).toContainText("進入1コースで走った走はありません");
  await expect(card).not.toContainText("走中");
  await expect(card).not.toContainText("※割合の分母");
  await expect(card.locator(".term-hint__button")).toHaveCount(0);
});

// /my はカードを出す前に取得の失敗を部品の失敗の1行にする（MyRaceCourse1Loss）。0走の文に倒さない
test("取得失敗は alert を出し、0走の文に倒さない", async ({ page }) => {
  await stubRacerScopedRuns(page, [], { fail: true });
  await gotoMyCourse1Loss(page, RACE);
  const part = page.locator("section.my-part").first();
  await expect(part.getByRole("alert")).toBeVisible({ timeout: 40000 });
  await expect(page.getByTestId("course1-loss")).toHaveCount(0);
  await expect(part).not.toContainText("走はありません");
  await expect(part).not.toContainText("走中");
});
