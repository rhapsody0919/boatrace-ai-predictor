import { test, expect } from "./fixtures.js";

// 枠別情報タブの期間の行は「今期／前の期／全期間」（docs/design/period-units/spec.md §4、オーナー 2026-12-22）。
// 直近3ヶ月・1ヶ月は外した（1コース数走で偶然で動く）。期はレースの日で決まる。
// 2026-09-26 津5R: 今期は 2026/5/1〜、前の期は 2025/11/1〜2026/4/30（記録は 2025-12 から）
const RACE = "/race/2026-09-26-09-05";

test.describe("枠別情報の期間の行は今期・前の期・全期間", () => {
  test("想定コースの表の行は 今期・前の期・全期間・当地・一般戦・SG・G1 で、直近の行は無い", async ({
    page,
  }) => {
    await page.goto(RACE);
    await page.locator(".race-tabs-btn", { hasText: "枠別情報" }).click();
    const labels = page.locator(
      // 見出しの名前だけ（今期・前の期は下に集計した期間を添える）
      ".rwit-today-row:not(.rwit-today-row-recent3) .rwit-today-label-name",
    );
    await expect(labels.first()).toBeVisible({ timeout: 30000 });
    await expect(labels).toHaveText([
      "今期",
      "前の期",
      "全期間",
      "当地",
      "一般戦",
      "SG・G1",
    ]);
    await expect(
      page.getByRole("button", { name: /直近[13]ヶ月/ }),
    ).toHaveCount(0);
  });

  test("前の期の行を押すと、帯の見出しに「前の期で」と出る", async ({
    page,
  }) => {
    await page.goto(RACE);
    await page.locator(".race-tabs-btn", { hasText: "枠別情報" }).click();
    const btn = page.getByRole("button", { name: /前の期/ }).first();
    await btn.waitFor({ timeout: 30000 });
    await btn.click();
    await expect(page.locator(".rwit-expanded-note").first()).toContainText(
      "前の期で",
    );
  });
});
