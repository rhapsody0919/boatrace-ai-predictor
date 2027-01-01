import { test, expect } from "./fixtures.js";
import { RACE_ID, serve } from "./outer-alert-live-mock.js";

/** 展示後の過去の成績は、展示後の行の版（live_model_version）の物だけを出す。知らない版の行に今の版の成績を付けない */

const open = (page) => page.goto(`/race/${RACE_ID}?tab=aiPrediction&outer_live=1`);
const card = (page) => page.getByTestId("oaba");

test("知っている版は、その版の過去の成績を出す", async ({ page }) => {
  await serve(page, { liveVersion: "live1" });
  await open(page);
  await expect(card(page)).toContainText("過去の展示後アラートの3着以内", { timeout: 30000 });
  await expect(card(page)).toContainText("5,413件中3,940件");
});

test("知らない版は線が分からないので、展示後の判定も成績も出さず、朝の札のまま", async ({ page }) => {
  await serve(page, { liveVersion: "live9" });
  await open(page);
  await expect(card(page).getByTestId("oaba-6")).toContainText("6号艇アラート", { timeout: 30000 });
  await expect(page.getByTestId("outer-alert-marks")).toHaveCount(0);
  await expect(card(page)).not.toContainText("過去の展示後アラート");
  await expect(card(page)).not.toContainText("5,413件中3,940件");
  await expect(card(page)).not.toContainText("展示タイムあり");
  await expect(card(page)).toContainText("結果を保証するものではありません");
  // 着順の表の朝の「アラート」の札は残る
  await expect(page.getByTestId("oapc-finish").locator(".oapc-alert-tag")).toHaveCount(1);
});

const list = (page) => page.getByTestId("outer-alert-today");

test("/today: 知らない版は、展示後の印も成績も出さない", async ({ page }) => {
  await serve(page, { liveVersion: "live9" });
  const liveRead = page.waitForResponse((r) => r.url().includes("/outer_alert_live"), { timeout: 30000 });
  await page.goto("/today?outer_live=1");
  await liveRead;
  await expect(list(page).locator(".outer-alert__row")).toHaveCount(1, { timeout: 30000 });
  // 応答を受けた後の描き直しを待ってから、無いことを見る
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("outer-alert-marks")).toHaveCount(0);
  await expect(list(page)).not.toContainText("過去の展示後アラート");
  await expect(list(page)).not.toContainText("展示タイムあり");
});
