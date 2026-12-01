import { test, expect } from "./fixtures.js";
import { gotoAnalysisTabOnFixedDate } from "./smoke/helpers.js";

/**
 * 選手×艇番別 回収率を、単勝・複勝の6艇の横の棒にする（G4 T-23）。
 *   - 値の横に走数、100% の点線（100円ずつ投じ続けて払戻の合計が元の額と同じ）
 *   - 目盛りは 0〜200% に固定し、超えた棒は右端で切る（値の文字は実の値）。サンプル0は棒なしで「データなし」
 *   - 金枠（best-motor）・緑（100%以上の色）は付けない。説明文と注記は画面に書かず見出しの「?」へ、見出しの横に札「過去180日」
 * 集計は RPC の値で、件数・値を固定するため行を差し替える（extime-ratebars.spec.js と同じ技法）。
 */
const rows = [
  [1, "一号 選手", 40, 85.2, 92.4],
  [2, "二号 選手", 35, 333.1, 120.5],
  [3, "三号 選手", 30, 0, 64.0],
  [4, "四号 選手", 17, 106.4, 88.8],
  [5, "五号 選手", 25, 45.0, 70.1],
  [6, "六号 選手", 0, null, null],
].map(([b, name, n, win, place]) => ({
  boat_number: b, racer_id: 4100 + b, player_name: name, sample_count: n,
  win_return_rate: win, place_return_rate: place,
}));

test.use({ viewport: { width: 375, height: 812 } });

test.beforeEach(async ({ page }) => {
  await page.route("**/rest/v1/rpc/get_race_return_rate*", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(rows) }),
  );
});

test("回収率: 単勝・複勝の6艇の横の棒に走数・100% の線・固定の目盛りを出し、色の判定と画面の注釈を外す", async ({ page }) => {
  await gotoAnalysisTabOnFixedDate(page, "returnrate");
  const box = page.locator(".motor-condition-container");
  const figs = box.locator("figure.rb");
  await expect(figs).toHaveCount(2, { timeout: 30000 });
  const [win, place] = [figs.nth(0), figs.nth(1)];
  await expect(win.locator(".rb-title")).toHaveText("単勝回収率");
  await expect(place.locator(".rb-title")).toHaveText("複勝回収率");

  const winRows = win.locator(".rb-row");
  await expect(winRows).toHaveCount(6);
  await expect(winRows.first().locator(".rb-label a")).toHaveText("一号選手");
  await expect(winRows.first().locator(".rb-label a")).toHaveAttribute("href", "/racer/4101");
  await expect(winRows.first().locator(".rb-value")).toContainText("85%");
  await expect(winRows.first().locator(".rb-count")).toHaveText("40走");

  // 200% を超えた棒は右端で切り、値の文字は実の値
  await expect(winRows.nth(1).locator(".rb-value")).toContainText("333%");
  await expect(winRows.nth(1).locator(".rb-bar--over")).toHaveCount(1);
  await expect(win.locator(".rb-bar--over")).toHaveCount(1);
  await expect(place.locator(".rb-bar--over")).toHaveCount(0);
  // サンプル0は「データなし」
  await expect(winRows.nth(5).locator(".rb-value")).toContainText("データなし");

  // 100% の点線は6行とも、目盛りは 0〜200% で2つの図とも同じ
  await expect(win.locator(".rb-ref")).toHaveCount(6);
  // 点線の位置の目盛り（.rb-tick--ref）は普通の目盛りの後ろに描かれ、100% の文字と重ねないよう空にしてある。それを除いた右端を見る
  await expect(win.locator(".rb-tick:not(.rb-tick--ref)").last()).toHaveText("200%");
  await expect(place.locator(".rb-tick:not(.rb-tick--ref)").last()).toHaveText("200%");
  await expect(win.locator(".rb-tick--ref")).toHaveText("");
  await expect(win.locator(".rb-legend")).toContainText("100% の点線");

  // 判定の色・表・画面の注釈は無い
  await expect(box.locator(".best-motor, .motor-ranking-table")).toHaveCount(0);
  await expect(box.locator(".section-description, .table-note")).toHaveCount(0);
  await expect(box.locator("h2 .rb-period")).toHaveText("過去180日");
  await box.locator("h2 .term-hint__button").click();
  await expect(page.getByText(/集計期間: 過去180日（\d{4}\/\d{2}\/\d{2}〜このレースの前まで）/)).toBeVisible();
});
