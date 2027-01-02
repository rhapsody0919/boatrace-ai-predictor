// 展示後の予想の形（?outer_live=1）でも、欠場の情報（直前情報）が読めない時はアラートの近くにそう書く。欠場が読めていれば、展示後の行が読めなくても欠場の艇は外す
import { test, expect } from "./fixtures.js";
import { RACE_ID, serve } from "./outer-alert-live-mock.js";

test.describe.configure({ timeout: 120_000 });

const MESSAGE = "欠場の情報を読み込めませんでした";
const failExhibition = (page) => page.route("**/rest/v1/exhibition_data*", (route) => route.fulfill({ status: 500, json: { message: "boom" } }));
const open = (page) => page.goto(`/race/${RACE_ID}?tab=aiPrediction&outer_live=1`);

test("レース詳細: 直前情報が読めない時は、カードの中のアラートの上に1回だけ書く", async ({ page }) => {
  await serve(page, { live: false });
  await failExhibition(page);
  await open(page);
  const card = page.getByTestId("oalv");
  await expect(card.getByText(MESSAGE)).toBeVisible({ timeout: 40000 });
  await expect(card.getByTestId("oaba-6")).toBeVisible();
  await expect(page.getByText(MESSAGE)).toHaveCount(1);
  const note = await card.getByText(MESSAGE).boundingBox();
  const alert = await card.getByTestId("oaba").boundingBox();
  expect(alert.y - (note.y + note.height)).toBeGreaterThanOrEqual(0);
  expect(alert.y - (note.y + note.height)).toBeLessThan(40);
});

test("レース詳細: 展示後の行が読めなくても、欠場の艇のアラートは出さない", async ({ page }) => {
  await serve(page, { absentBoat: 6, fail: true });
  await open(page);
  await expect(page.getByTestId("oalv")).toContainText("展示後の予想を読み込めませんでした", { timeout: 40000 });
  await expect(page.getByTestId("oaba")).toHaveText("5・6号艇アラート なし（6号艇が欠場）");
  await expect(page.getByText(MESSAGE)).toHaveCount(0);
});

test("/today: 直前情報が読めない時は、1回だけ書いて一覧は残す", async ({ page }) => {
  await serve(page, { live: false });
  await failExhibition(page);
  await page.goto("/today?outer_live=1");
  const today = page.getByTestId("outer-alert-today");
  // 失敗の文は上の AI予想の節に1回。アラートの節には、外せていないことを短く書く（2027-01-02 の #5921 の評価を受けた窓口の判断）
  await expect(today).toContainText("欠場の艇が一覧に残っている場合があります", { timeout: 40000 });
  await expect(today).toContainText("展示後のアラートを読み込めませんでした");
  await expect(page.getByText(MESSAGE)).toHaveCount(1);
  await expect(today.locator(".outer-alert__row")).toHaveCount(1);
});
