import { test, expect } from "./fixtures.js";
import { RACE_ID, serve } from "./outer-alert-live-mock.js";

/**
 * 展示後の予想のカード: 読み込み中も題とアラートを出し、展示の値が届いてもアラートの位置とカードの高さがほぼ動かない。
 * 率の表が1つも無いレースは、PC でも1列
 */

test.describe.configure({ timeout: 120_000 });

const open = (page) => page.goto(`/race/${RACE_ID}?tab=aiPrediction&outer_live=1`);
const card = (page) => page.getByTestId("oalv");
const read = (page) =>
  card(page).evaluate((el) => {
    const c = el.getBoundingClientRect();
    return { height: c.height, alertTop: el.querySelector('[data-testid="oaba"]').getBoundingClientRect().top - c.top };
  });

for (const width of [375, 1440])
  for (const [stage, opts] of [["展示後", {}], ["計算待ち", { live: false }], ["展示の前", { live: false, exhibition: "preRace" }]])
    test(`${width}px ${stage}: 読み込みの前後でアラートとカードの高さが動かない`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await serve(page, opts);
      let release;
      const gate = new Promise((resolve) => (release = resolve));
      await page.route("**/rest/v1/race_original_exhibition*", async (route) => {
        await gate;
        await route.fallback();
      });
      await open(page);
      await expect(card(page).getByTestId("oaba")).toBeVisible({ timeout: 40000 });
      await expect(card(page)).toHaveAttribute("aria-busy", "true");
      await expect(card(page).locator("h3").first()).toContainText("展示後の予想");
      await page.waitForTimeout(1000);
      const before = await read(page);
      release();
      await expect(page.getByTestId("oalv-forecast")).toBeVisible({ timeout: 40000 });
      await page.waitForTimeout(1000);
      const after = await read(page);
      expect(Math.abs(after.alertTop - before.alertTop), "アラートの位置").toBeLessThanOrEqual(48);
      expect(Math.abs(after.height - before.height), "カードの高さ").toBeLessThanOrEqual(48);
    });

test("1440px: 率の表が無いレースは1列（幅720px まで）", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // 風が弱く、まわり足の値が無いので、どの表も出ない
  await serve(page, { weather: { windSpeed: 1, windDirection: "北", waveHeight: 1 } });
  await page.route("**/rest/v1/race_original_exhibition*", (route) => route.fulfill({ json: [] }));
  await open(page);
  await expect(page.getByTestId("oalv-forecast")).toBeVisible({ timeout: 40000 });
  await expect(card(page).locator('[data-testid^="oalv-table-"]')).toHaveCount(0);
  const alert = await card(page).getByTestId("oaba").boundingBox();
  const forecast = await page.getByTestId("oalv-forecast").boundingBox();
  expect(forecast.y).toBeGreaterThan(alert.y + alert.height - 1);
  expect(forecast.width).toBeLessThanOrEqual(720);
});

test("断りはカードのいちばん下に1回（読み込み中の後も見える）", async ({ page }) => {
  await serve(page, {});
  await open(page);
  await expect(page.getByTestId("oalv-forecast")).toBeVisible({ timeout: 40000 });
  for (const text of ["買い目ではありません。", "結果を保証するものではありません", "20歳以上"]) {
    await expect(card(page).getByText(text, { exact: false }).filter({ visible: true })).toHaveCount(1);
  }
  await expect(card(page).locator(":scope > :last-child")).toContainText("20歳以上");
});

test("旗が切の画面のアラートの断りは残る", async ({ page }) => {
  await serve(page, {});
  await page.goto(`/race/${RACE_ID}?tab=aiPrediction`);
  const disc = page.getByTestId("oaba").locator(".oaba-disc");
  await expect(disc).toBeVisible({ timeout: 40000 });
  await expect(disc).toContainText("買い目ではありません。結果を保証するものではありません。");
  await expect(disc).toContainText("20歳以上");
});
