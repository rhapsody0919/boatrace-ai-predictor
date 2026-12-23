// /my の直前情報の部品（展示・水面と進入・スタート）は、まだ出ていないとき、空白や「—」だらけの表でなく1行の案内を出し、部品の枠から出ない。
// 締切前は「未発表」、締切後は「取得できていません」＋公式の直前情報へのリンク（公式の未公開と当社の取得の欠けを分ける）
import { test, expect } from "../fixtures.js";

const PARTS = [
  { card: "myRace.before", testid: "my-race-before" },
  { card: "myRace.before.water", testid: "my-race-before-water" },
  { card: "myRace.before.start", testid: "my-race-before-start" },
];
// 録画の時計はこの日の夜（締切後）。締切前は時計を朝9時（JST）に戻す。1Rの締切は 10:45
const BEFORE_DEADLINE = "2026-12-05T00:00:00Z";

for (const closed of [false, true]) for (const part of PARTS) {
  test(`/my ${part.card}: 展示がまだ出ていないとき${closed ? "（締切後）取得できていませんと公式へのリンク" : "（締切前）「未発表」"}の1行を出す`, async ({ page }) => {
    await page.addInitScript((card) => {
      localStorage.setItem("boatai:cookie-consent", "rejected");
      localStorage.setItem("boatai-user:layout:myRace", JSON.stringify({ version: 1, scene: "myRace", items: [{ card }] }));
    }, part.card);
    if (!closed) await page.clock.setFixedTime(new Date(BEFORE_DEADLINE));
    // 展示がまだ出ていない状態（exhibition_data に行が無い）にする
    await page.route("**/rest/v1/exhibition_data*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
    await page.goto("/my?race=2026-12-05-02-01", { waitUntil: "domcontentloaded" });
    const root = page.getByTestId(part.testid);
    const notice = root.getByTestId("my-before-pending");
    await expect(notice).toBeVisible({ timeout: 30000 });
    if (closed) {
      await expect(notice).toContainText("取得できていません");
      await expect(notice.locator("a")).toHaveAttribute("href", /boatrace\.jp\/owpc\/pc\/race\/beforeinfo\?rno=1&jcd=02&hd=20261205/);
    } else {
      await expect(notice).toContainText("未発表");
      await expect(notice.locator("a")).toHaveAttribute("href", /boatrace\.jp\/owpc\/pc\/race\/beforeinfo\?rno=1&jcd=02&hd=20261205/);
    }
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
