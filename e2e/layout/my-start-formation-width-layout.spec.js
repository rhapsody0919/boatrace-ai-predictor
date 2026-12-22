// /my の「スタート」の隊形の図: 部品が1段まるごとの幅（PC 1440px の全幅の段）のときだけ広げる（上限 540px）。
// 半分の幅の段・375px では今までの上限 480px のまま。録画の日の戸田1R
import { test, expect } from "../fixtures.js";

const svgWidth = async (page, items) => {
  test.setTimeout(120000);
  await page.addInitScript((value) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:myRace", value);
  }, JSON.stringify({ version: 1, scene: "myRace", items }));
  await page.goto("/my?race=2026-12-05-02-01", { waitUntil: "domcontentloaded" });
  const svg = page.locator('[data-card="myRace.before.start"] .rr-formation-svg');
  await expect(svg).toBeVisible({ timeout: 40000 });
  await page.waitForTimeout(500);
  return Math.round((await svg.boundingBox()).width);
};

test("PC: 全幅の段のスタートは隊形の図を広げ、上限 540px で止める", async ({ page }) => {
  test.skip(page.viewportSize().width < 1200, "PC（1200px 以上）の並び");
  const w = await svgWidth(page, [{ card: "myRace.before" }, { card: "myRace.before.water" }, { card: "myRace.before.start" }]);
  expect(w, "480px より広い").toBeGreaterThan(500);
  expect(w, "上限 540px").toBeLessThanOrEqual(540);
});

test("幅を選んで半分の幅にしたスタートの図は 480px 以内のまま（375px も同じ）", async ({ page }) => {
  // 部品が1つだけだと 768〜1199px では1列（潰れた列の分だけ広がる）で全幅になるので、隣に展示を置いて2列にする
  const w = await svgWidth(page, [{ card: "myRace.before", span: 2 }, { card: "myRace.before.start", span: 2 }]);
  expect(w, "480px 以内").toBeLessThanOrEqual(480);
});
