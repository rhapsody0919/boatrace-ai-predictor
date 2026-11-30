import { test, expect } from "./fixtures.js";

// G1 束6 ⑦（plan.md §14、オーナー 2026-11-30）: 条件別の表の母数は文でなく各行の「N走（M走中）」に出し、
// 母数が他の行と違う行のまとまりの上に区切りの行と「?」、最終日の行名に「?」を置く。
// 戸田5R 2026-09-21（basic-info-values・race-detail-basic-2 と同じレース）
const RACE = "/race/2026-09-21-02-05";

async function openConditions(page, boatIndex) {
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  await expect(page.locator(".rbit-bar-row")).toHaveCount(6, {
    timeout: 25000,
  });
  await page.locator(".rbit-bar-row").nth(boatIndex).click();
  await page.locator(".rbit-expanded-tab", { hasText: "条件別" }).click();
  const table = page.locator(".rbit-conditions-table");
  await expect(table).toBeVisible({ timeout: 25000 });
  return table;
}

async function expectHint(page, scope, text) {
  await scope.locator(".term-hint__button").click();
  await expect(page.locator(".term-hint__popover")).toContainText(text);
  await scope.locator(".term-hint__button").click();
  await expect(page.locator(".term-hint__popover")).toHaveCount(0);
}

test("母数が違う行のまとまりの上に区切りの行を置き、判定できた走だけを数える理由は「?」の中に入れる", async ({
  page,
}) => {
  const table = await openConditions(page, 0);
  const group = table.locator(".rbit-conditions-group");
  await expect(group).toHaveCount(1);
  await expect(group).toHaveText("母数が違う行（条件が分かる走だけ）?");
  // 区切りの次の行が、母数の違う最初の行（初日）
  await expect(
    table.locator(".rbit-conditions-group + tr th"),
  ).toHaveText("初日");
  await expectHint(page, group, "判定できた走だけで数えています");
  // 最終日の構造の差（優勝戦を含む）は行名の「?」の中に
  const finalDay = table.locator("th", { hasText: "最終日" });
  await expectHint(page, finalDay, "1着率が高めに出やすく");
});

test("江戸川の走がある選手は、区切りの「?」の中に「波5cm以上」から除いた走数を書く（BOA-584）", async ({
  page,
}) => {
  // 2026-09-21 戸田5R の2号艇は、取得できる期間に江戸川の走がある（basic-info-values と同じ）
  const table = await openConditions(page, 1);
  await expectHint(
    page,
    table.locator(".rbit-conditions-group"),
    /「波5cm以上」からは、江戸川の走（\d+走）を除いています/,
  );
});
