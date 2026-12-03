// ミニ出走表の期ごとの線の枠で、全国勝率・平均ST に加えて全国2連率（公式の期別成績の2連対率）に切り替えられる
// （V-32、オーナー 2026-12-03 案1「推移の部品を再利用」。期ごとの線の部品 RaceCardPeriodLines をそのまま使う）
import { test, expect } from "./fixtures.js";
import { periodsEndedBefore } from "../src/pure/basicInfoStatsPeriodMeet.js";

test.describe.configure({ timeout: 180_000 });

const DATE = "2026-09-24";

// 期 k（0 が一番古い）。n 人目（登録番号の小さい順）の2連率は 30 + n×2 + k×1.5、勝率と平均ST は全員同じ
async function routePeriods(page) {
  const ps = periodsEndedBefore(DATE, 5);
  await page.route("**/rest/v1/racer_period_stats*", (route) => {
    const url = decodeURIComponent(route.request().url());
    if (url.includes("limit=1"))
      return route.fulfill({ json: [{ racer_id: 1 }] });
    const ids = (url.match(/racer_id=in\.\(([^)]*)\)/)?.[1] ?? "")
      .split(",")
      .map(Number)
      .sort((a, b) => a - b);
    const rows = ids.flatMap((id, n) =>
      ps.map((p, j) => {
        const k = 4 - j;
        return {
          racer_id: id,
          period_year: p.periodYear,
          period_no: p.periodNo,
          calc_from: p.calcFrom,
          calc_to: p.calcTo,
          win_rate: 5,
          top2_rate: 30 + n * 2 + k * 1.5,
          avg_st: 0.15,
          starts: 100,
          finals: 1,
          wins: 0,
          grade: "A1",
        };
      }),
    );
    return route.fulfill({ json: rows });
  });
}

test("全国2連率に切り替えると、6艇の期ごとの2連率の線と右端の値を出す", async ({
  page,
}) => {
  await routePeriods(page);
  await page.goto(`/races/${DATE}/1`, { waitUntil: "domcontentloaded" });
  const card = page.locator(".race-list-section .race-card").first();
  await expect(card.locator(".rcdt-table")).toBeVisible({ timeout: 60_000 });
  await card.locator(".rcdt-expand-btn").click();
  const box = card.locator(".rcpl");
  await expect(box.locator(".rcpl-svg")).toBeVisible({ timeout: 60_000 });

  const chip = box.getByRole("button", { name: "全国2連率" });
  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(box.locator(".rcpl-title")).toHaveText(
    /^6艇の公式の期ごとの全国2連率（直近5期）/,
  );
  await expect(box.locator(".rcpl-svg")).toHaveAttribute(
    "aria-label",
    "全国2連率",
  );
  await expect(box.locator("[data-boat]")).toHaveCount(6);
  // 右端の札の一番上は、最新の期の2連率が一番高い艇（30 + 5×2 + 4×1.5）
  await expect(box.locator(".rcpl-end-value").first()).toHaveText("46.0");
  // 縦軸の目盛りは 10 ずつ（%）
  await expect(box.locator(".tl-tick", { hasText: /^40$/ })).toHaveCount(1);
});
