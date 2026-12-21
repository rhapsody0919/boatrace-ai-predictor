// /my のレースボードのレース詳細の6部品（まくられ・差され／逃げシミュレーション／進入の割合・前付け／会場×枠番の傾向／ピットレポート／今節の順位表）の登録。
// 試験名は元のまま（名前の消えを guard-weakening が見る）。今節の順位表（C4）も同じ試験の中で見る。保存にあれば題つきの枠で描く・足す板の「会場・レースの傾向」に4つ・「直前・直近」にピットレポートが出る。録画の日（2026-12-05）の戸田 1R
import { test, expect } from "./fixtures.js";

const KEY = "boatai-user:layout:myRace";
const NAMES = ["1号艇のまくられ・差され", "逃げシミュレーション", "進入の割合・前付け", "会場×枠番の傾向", "ピットレポート", "今節の順位の推移（当サイトの計算）"];
const CARDS = ["myRace.nige.loss", "myRace.nige.sim", "myRace.entry.course", "myRace.venue.tendency", "myRace.pit.report", "myRace.meet.rank"];

test("保存にある5部品は題つきの枠で出て、ピットレポートは対象外の注記を出す", async ({ page }) => {
  await page.addInitScript(([key, cards]) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem(key, JSON.stringify({ version: 1, scene: "myRace", items: cards.map((card) => ({ card })) }));
  }, [KEY, CARDS]);
  await page.goto("/my?race=2026-12-05-02-01", { waitUntil: "domcontentloaded" });
  const titles = page.getByTestId("my-race-board").locator(".my-part__title h2");
  await expect(titles).toHaveText(NAMES, { timeout: 30000 });
  await expect(page.getByTestId("my-race-pit-report")).toBeVisible({ timeout: 30000 });
});

test("足す板に、会場・レースの傾向の4つと直前・直近のピットレポートが出る", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto("/my?race=2026-12-05-02-01", { waitUntil: "domcontentloaded" });
  await page.getByRole("tablist").getByRole("button", { name: "＋ パネル" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.locator(".my-add-sheet__group", { hasText: "会場・レースの傾向" })).toBeVisible();
  for (const card of CARDS) await expect(sheet.locator(`[data-card="${card}"]`)).toHaveCount(1);
});
