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

test("知らない版は、朝と展示後の印だけで、過去の成績の行を出さない", async ({ page }) => {
  await serve(page, { liveVersion: "live9" });
  await open(page);
  await expect(card(page).getByTestId("oaba-5")).toContainText("展示後", { timeout: 30000 });
  await expect(card(page)).not.toContainText("過去の展示後アラート");
  await expect(card(page)).not.toContainText("5,413件中3,940件");
  await expect(card(page)).not.toContainText("展示タイムあり");
  await expect(card(page)).toContainText("結果を保証するものではありません");
});

const list = (page) => page.getByTestId("outer-alert-today");

test("/today: 知らない版は印だけで、過去の成績の行を出さない", async ({ page }) => {
  await serve(page, { liveVersion: "live9" });
  await page.goto("/today?outer_live=1");
  await expect(list(page)).toContainText("展示後", { timeout: 30000 });
  await expect(list(page)).not.toContainText("過去の展示後アラート");
  await expect(list(page)).not.toContainText("展示タイムあり");
});
