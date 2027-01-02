import { test, expect } from "./fixtures.js";
import { BEFORE, BEFORE_ID, serve } from "./outer-alert-live-mock.js";

/** 欠場の情報を読めないと、欠場の艇にも札が付き得る。札が出る画面では失敗と出す（AI予想タブの外と /my） */

test.describe.configure({ timeout: 120_000 });

const MESSAGE = "欠場の情報を読み込めませんでした";
const open = async (page, path) => {
  await serve(page, { date: BEFORE, live: false });
  await page.route("**/rest/v1/exhibition_data*", (route) => route.fulfill({ status: 500, json: { message: "boom" } }));
  await page.goto(path);
};

test("レース詳細の基本情報タブ: 札は残し、欠場の情報の失敗を1回出す", async ({ page }) => {
  await open(page, `/race/${BEFORE_ID}?tab=basic`);
  await expect(page.getByTestId("race-detail-alert-jump")).toBeVisible({ timeout: 30000 });
  await expect(page.getByText(MESSAGE)).toHaveCount(1);
});

test("/my の締切が近いレース: 欠場の情報の失敗を1回出す", async ({ page }) => {
  await open(page, "/my");
  await expect(page.getByTestId("outer-alert-badge-6").first()).toBeVisible({ timeout: 30000 });
  await expect(page.getByText(MESSAGE)).toHaveCount(1);
});
