import { test, expect } from "./fixtures.js";

// G1 束6（plan.md §14、オーナー 2026-11-30「画面の注釈は「?」へ」）: 基本情報の条件別の表の注記は、
// 画面に値・母数・短い札だけを残し、読み方と理由は「?」の中へ移す。
// 戸田5R 2026-09-21（basic-info-values・race-detail-basic-2 と同じレース）
const RACE = "/race/2026-09-21-02-05";

async function openConditions(page) {
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  await expect(page.locator(".rbit-bar-row")).toHaveCount(6, {
    timeout: 25000,
  });
  await page.locator(".rbit-bar-row").first().click();
  await page.locator(".rbit-expanded-tab", { hasText: "条件別" }).click();
  await expect(page.locator(".rbit-conditions-table")).toBeVisible({
    timeout: 25000,
  });
}

async function expectHint(page, line, text) {
  await line.locator(".term-hint__button").click();
  await expect(page.locator(".term-hint__popover")).toContainText(text);
  await line.locator(".term-hint__button").click();
  await expect(page.locator(".term-hint__popover")).toHaveCount(0);
}

test("条件別の注記は値と短い札だけを出し、理由は「?」の中に入れる", async ({
  page,
}) => {
  await openConditions(page);

  // 見出し: 一致しないことは画面に残し、理由（集計の方法の違い）は「?」へ
  const note = page.locator(".rbit-conditions-note");
  await expect(note).toContainText("一致しません");
  await expect(note).not.toContainText("集計方法");
  await expectHint(page, note, "集計の方法が違う");

  // 全コース込み: 今日の枠での走数は残し、「枠別情報」への案内は「?」へ
  const course = page.locator(".rbit-conditions-caveat").first();
  await expect(course).toContainText(
    /全コース込み（今日と同じ\d枠での出走は過去\d+走）/,
  );
  await expect(course).not.toContainText("枠別情報");
  await expectHint(page, course, "「枠別情報」タブ");

  // F持ちの平均ST: 値と n は残し、STで見る理由は「?」へ
  const fst = page.locator(".rbit-conditions-caveat", {
    hasText: "F持ちの平均ST",
  });
  await expect(fst).toContainText(
    /F持ちの平均ST .+（n=\d+）／Fなし .+（n=\d+）/,
  );
  await expect(fst).not.toContainText("本筋");
  await expectHint(page, fst, "STで見るのが本筋");
});

test("絞り込み中の見出しは「公式値」と書かず、違いの理由は「?」の中に入れる", async ({
  page,
}) => {
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  await expect(page.locator(".rbit-bar-row")).toHaveCount(6, {
    timeout: 25000,
  });
  await page.locator(".rbit-chip", { hasText: "一般戦" }).first().click();
  await expect(page.locator(".rbit-chip").first()).toHaveText("1着率");
  await page.locator(".rbit-bar-row").first().click();
  await page.locator(".rbit-expanded-tab", { hasText: "条件別" }).click();
  const note = page.locator(".rbit-conditions-note");
  await expect(note).toContainText("絞り込みにかかわらず全期間", {
    timeout: 25000,
  });
  await expect(note).toContainText("一致しないことがあります");
  await expect(note).not.toContainText("公式値");
  await expectHint(page, note, "絞り込んだ条件での集計");
});
