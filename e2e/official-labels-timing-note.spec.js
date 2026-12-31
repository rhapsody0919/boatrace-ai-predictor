import { test, expect } from "./fixtures.js";

/**
 * 直前情報のタブに「札は締切の約60分前から出る」を、公式の札（進入固定・安定板使用）の有無に依らず、頭の説明の1段落に書く。
 * 札が無い時に「このレースには無い」と読まれないため。終わったレースでは出さない
 */
const OPEN_RACE = "2026-12-05-12-11"; // 録画の時刻で締切前
const FINISHED = "2026-09-27-20-12";
const LABELS_URL = /\/rest\/v1\/race_conditions\?.*race_labels/;

async function open(page, race, { lang = "", width = 375, rows = [] } = {}) {
  await page.setViewportSize({ width, height: 812 });
  await page.route(LABELS_URL, (r) => r.fulfill({ json: rows }));
  await page.goto(`${lang}/race/${race}?tab=beforeInfo`);
  await expect(page.locator("#race-before-info-tab")).toBeVisible({ timeout: 25000 });
}
const note = (page) => page.getByTestId("before-info-subtitle");

test("締切前のレースは、札が無くても出る時刻を書く", async ({ page }) => {
  await open(page, OPEN_RACE);
  await expect(page.locator("[data-testid^='race-label-']")).toHaveCount(0);
  await expect(note(page)).toHaveText(/締切30\/15\/10分前.*進入固定.*安定板使用.*締切の約60分前/);
  // 説明は1段落だけ（2段落だとスマホで展示の表が下がる）
  await expect(page.locator("#race-before-info-tab > .rbi-subtitle")).toHaveCount(1);
});

test("終わったレースには出さない", async ({ page }) => {
  await open(page, FINISHED);
  await expect(note(page)).toContainText("締切30/15/10分前");
  await expect(note(page)).not.toContainText("進入固定");
});

for (const [lang, name] of [["/en", "Fixed courses"], ["/ko", "진입 고정"], ["/zh-TW", "進場固定"]]) {
  test(`${lang} は札と同じ呼び名で書き、横にはみ出さない`, async ({ page }) => {
    await open(page, OPEN_RACE, { lang });
    await expect(note(page)).toContainText(name);
    await expect(note(page)).toContainText("60");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
