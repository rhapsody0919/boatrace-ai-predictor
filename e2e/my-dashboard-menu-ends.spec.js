// /my マイボードの ⋯ の「先頭へ」「末尾へ」（visual-designer 2026-12-17 の P1: 上へ・下へだけでは部品が多いと遠くへ運べない）。
// 「先頭へ」「末尾へ」と呼ぶ（「上へ」「下へ」と取り違えない名）。1回で先頭・末へ動き、動かした部品まで画面を送り、保存に残る。先頭では「先頭へ」、末では「末尾へ」を押せない
import { test, expect } from "./fixtures.js";

const KEY = "boatai-user:layout:my";
// 既定の6つ（オーナー 2026-12-02、spec §2）
const DEFAULT = ["締切が近いレース", "今日のイン崩れ注意度", "今日の SG・G1", "お気に入り選手の出走", "勝率の変化", "今日の開催"];
const names = (page) => page.locator(".my-part__title h2").allTextContents();
const part = (page, name) => page.locator(".my-part", { has: page.locator(".my-part__title h2", { hasText: name }) });
const menu = (page, name) => part(page, name).getByRole("button", { name: `${name}のメニュー` });
const stored = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k))?.items.map((it) => it.card), KEY);

test("末尾へ・先頭へで1回で末・先頭へ動き、保存に残る", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".my-part__title h2").first()).toHaveText(DEFAULT[0], { timeout: 20000 });

  await menu(page, DEFAULT[0]).click();
  await expect(page.getByRole("menuitem", { name: "先頭へ" })).toBeDisabled();
  await page.getByRole("menuitem", { name: "末尾へ" }).click();
  expect(await names(page)).toEqual([...DEFAULT.slice(1), DEFAULT[0]]);
  await expect(part(page, DEFAULT[0])).toBeInViewport(); // 動かした部品まで送る（画面の外へ飛んで「消えた」と迷わない）

  await menu(page, DEFAULT[0]).click();
  await expect(page.getByRole("menuitem", { name: "末尾へ" })).toBeDisabled();
  await page.keyboard.press("Escape");

  await menu(page, DEFAULT[4]).click();
  await page.getByRole("menuitem", { name: "先頭へ" }).click();
  const expected = [DEFAULT[4], DEFAULT[1], DEFAULT[2], DEFAULT[3], DEFAULT[5], DEFAULT[0]];
  expect(await names(page)).toEqual(expected);
  expect(await stored(page)).toEqual(["my.formRanking", "my.todayInCaution", "my.gradeRacesToday", "my.favoriteRuns", "my.venuesToday", "my.upcomingDeadline"]);
});
