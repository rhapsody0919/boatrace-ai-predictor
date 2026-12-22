import { test, expect } from "./fixtures.js";

// 基本情報タブの期間のチップは「公式（過去6か月）｜今期｜前の期」（docs/design/period-units/spec.md、オーナー 2026-12-22）。
// 直近3ヶ月・直近1ヶ月は外した（日数の窓は1コース数走で偶然で動く）。
// 前の期はレースの日の属する期の1つ前の算出期（5/1〜10/31・11/1〜4/30）。札は公式の「前期・後期」（半年の期の名）と読み違えないよう「前の期」（取りまとめ 2026-12-22、ファン評価 P2）。
// 2026-09-26 津5R の1号艇（飯山泰、3940）: 録画の走の記録（get_racer_scoped_race_rows）を数えると、
// 結果のある走は前期（2025-11-01〜2026-04-30。記録は 2025-12-04 から）126走、今期（2026-05-01〜）はこのレースより前が116走（後の走を入れると141走）
const RACE = "/race/2026-09-26-09-05";

async function openPeriods(page) {
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  await page.locator(".rbit-bar-row").first().waitFor({ timeout: 30000 });
  await page.locator(".rbit-period-details summary").click();
}

const chip = (page, name) =>
  page.locator(".rbit-period-details .rbit-chip", { hasText: name });

test.describe("基本情報タブの期間は公式・今期・前期", () => {
  test("チップは3つで、公式の札に「過去6か月」を書く。直近3ヶ月・1ヶ月は無い", async ({
    page,
  }) => {
    await openPeriods(page);
    await expect(page.locator(".rbit-period-details .rbit-chip")).toHaveText([
      "公式（過去6か月）",
      "今期",
      "前の期",
    ]);
    await expect(chip(page, "直近")).toHaveCount(0);
  });

  test("前期を選ぶと、前期の日付を書き、その期の走だけで数える", async ({
    page,
  }) => {
    await openPeriods(page);
    await chip(page, "前の期").click();
    await expect(
      page.locator(".rbit-period-details .rbit-chip.is-active"),
    ).toHaveText("前の期");
    await expect(page.locator(".rbit-period-caveat").first()).toContainText(
      // 記録の始まり（2025/12/3）より前は数えられないので、注記の始まりを切る（ファン評価 P2）
      "前の期は 2025/12/3〜2026/4/30 の当サイトに記録した走から計算",
    );
    await expect(page.locator(".rbit-bar-row").first()).toContainText(
      "(n=126)",
    );
  });

  test("今期はこのレースより前の走だけで数える（後の走を入れると141走）", async ({
    page,
  }) => {
    await openPeriods(page);
    await chip(page, "今期").click();
    await expect(page.locator(".rbit-bar-row").first()).toContainText(
      "(n=116)",
    );
  });

  test("公式の「過去6か月」は全国の率だけ。当地・平均STでは窓が違うので付けない", async ({
    page,
  }) => {
    await openPeriods(page);
    const official = page.locator(".rbit-period-details .rbit-chip").first();
    await page.locator(".rbit-chip", { hasText: /^当地$/ }).click();
    await expect(official).toHaveText("公式");
    await page.locator(".rbit-chip", { hasText: /^全国$/ }).click();
    await expect(official).toHaveText("公式（過去6か月）");
    await page.locator(".rbit-chip", { hasText: /^平均ST$/ }).click();
    await expect(official).toHaveText("公式");
  });
});
