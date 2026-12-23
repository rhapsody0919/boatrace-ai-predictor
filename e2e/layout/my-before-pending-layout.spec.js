// /my の直前情報の部品（展示・水面と進入・スタート）は、締切前でまだ出ていないとき、空白や「—」だらけの表でなく「未発表」の1行を出し、部品の枠から出ない
import { test, expect } from "../fixtures.js";

const PARTS = [
  { card: "myRace.before", testid: "my-race-before" },
  { card: "myRace.before.water", testid: "my-race-before-water" },
  { card: "myRace.before.start", testid: "my-race-before-start" },
];

for (const part of PARTS) {
  test(`/my ${part.card}: 展示がまだ出ていないとき「未発表」の1行を出す`, async ({ page }) => {
    await page.addInitScript((card) => {
      localStorage.setItem("boatai:cookie-consent", "rejected");
      localStorage.setItem("boatai-user:layout:myRace", JSON.stringify({ version: 1, scene: "myRace", items: [{ card }] }));
    }, part.card);
    // 展示がまだ出ていない状態（exhibition_data に行が無い）にする
    await page.route("**/rest/v1/exhibition_data*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
    await page.goto("/my?race=2026-12-05-02-01", { waitUntil: "domcontentloaded" });
    const root = page.getByTestId(part.testid);
    const notice = root.getByTestId("my-before-pending");
    await expect(notice).toBeVisible({ timeout: 30000 });
    await expect(notice).toContainText("未発表");
    const m = await notice.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const host = el.closest("[data-testid^='my-race-before']").getBoundingClientRect();
      return { width: Math.round(r.width), left: Math.round(r.left - host.left), right: Math.round(host.right - r.right), font: parseFloat(getComputedStyle(el).fontSize) };
    });
    expect(m.left, `枠の左から出ない ${JSON.stringify(m)}`).toBeGreaterThanOrEqual(0);
    expect(m.right, `枠の右から出ない ${JSON.stringify(m)}`).toBeGreaterThanOrEqual(0);
    expect(m.font, "字は13px以上").toBeGreaterThanOrEqual(13);
    if (part.card === "myRace.before") await expect(root.locator(".drt-table")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "ページが横にはみ出さない").toBe(true);
  });
}
