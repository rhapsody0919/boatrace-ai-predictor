// レース一覧のミニ出走表を開くと「平均STの推移（直近30走ごと）」の畳みが出て、押すと基本情報タブ・思考アシストと同じ
// 6艇の推移の図を出す（V-35、オーナー 2026-12-03 案1「推移の部品を再利用」）。開くまで6人分の走を取らない
import { test, expect } from "./fixtures.js";

test.describe.configure({ timeout: 180_000 });

// 思考アシストの試験と同じ例のレース（2026-10-06 徳山10R）。録画に6人分の走がある
const DATE = "2026-10-06";
const VENUE = 18;
const RACE_INDEX = 9;
const TITLE = "平均STの推移（直近30走ごと）";

test("ミニ出走表を開いてから推移の畳みを押すと、6艇の平均ST（直近30走）の推移を出す", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(`/races/${DATE}/${VENUE}`, { waitUntil: "domcontentloaded" });
  const card = page.locator(".race-list-section .race-card").nth(RACE_INDEX);
  await expect(card.locator(".rcdt-table")).toBeVisible({ timeout: 60_000 });
  const fold = card.getByRole("button", { name: TITLE });
  // 表を開くまでは畳みも出さない
  await expect(fold).toHaveCount(0);
  await card
    .getByRole("button", { name: /^勝率の変化・展示・回収率まで見る/ })
    .click();
  await expect(fold).toBeVisible();
  await expect(fold).toHaveAttribute("aria-expanded", "false");
  await expect(card.locator(".trc-svg")).toHaveCount(0);

  await fold.click();
  await expect(fold).toHaveAttribute("aria-expanded", "true");
  await expect(card.locator(".trc-title")).toHaveText(TITLE);
  await expect(card.locator(".trc-svg")).toHaveAttribute("aria-label", TITLE, {
    timeout: 30_000,
  });
  // 6艇の線の右端の札
  await expect(card.locator(".trc-svg .tl-end-value")).toHaveCount(6);
});
