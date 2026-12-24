// /my の公開（T6、2026-12-24）の入口。公開の旗（MY_DASHBOARD_PUBLIC）だけで出る:
//   - レース詳細（今日のレース・ja）のタブの上の「＋気になる」→ /my の気になるレースに出る → もう一度押すと外れる
//   - ヘッダの「マイボード」は出し分け my_arm の on の端末に出て、off の端末には窓の間は出ない
// 時計は録画の日（2026-12-05）に固定される（e2e/fixtures.js）。住之江 12R は今日のレース
import { test, expect } from "./fixtures.js";

const RACE_ID = "2026-12-05-12-12";
const ARM_KEY = "boatai-user:my-arm";

test("レース詳細の「＋気になる」で足すと /my に出て、もう一度押すと外れる", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto(`/race/${RACE_ID}`, { waitUntil: "domcontentloaded" });
  const pin = page.getByRole("button", { name: "＋気になる" });
  await expect(pin).toBeVisible({ timeout: 30000 });
  await pin.click();
  await expect(page.getByRole("button", { name: "✓ 気になる" })).toHaveAttribute("aria-pressed", "true");

  await page.goto("/my", { waitUntil: "domcontentloaded" });
  const part = page.locator(".my-part", { has: page.locator(".my-part__title h2", { hasText: "気になるレース" }) });
  await expect(part).toBeVisible({ timeout: 30000 });

  await page.goto(`/race/${RACE_ID}`, { waitUntil: "domcontentloaded" });
  const on = page.getByRole("button", { name: "✓ 気になる" });
  await expect(on).toBeVisible({ timeout: 30000 });
  await on.click();
  await expect(page.getByRole("button", { name: "＋気になる" })).toHaveAttribute("aria-pressed", "false");
});

test("英語のページには「＋気になる」を出さない（/my は ja だけ）", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto(`/en/race/${RACE_ID}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("h1, h2").first()).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole("button", { name: /気になる/ })).toHaveCount(0);
});

for (const [arm, visible] of [["on", true], ["off", false]]) {
  test(`ヘッダの「マイボード」は my_arm=${arm} の端末で${visible ? "出る" : "窓の間は出ない"}`, async ({ page }) => {
    await page.addInitScript(([key, a]) => {
      localStorage.setItem("boatai:cookie-consent", "rejected");
      localStorage.setItem(key, JSON.stringify({ v: 1, arm: a }));
    }, [ARM_KEY, arm]);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator("header").first()).toBeVisible({ timeout: 30000 });
    await page.waitForTimeout(1500);
    // ヘッダの入口（.nav-btn-my）。トップの「お気に入り」の節の /my へのリンクは組に依らず出るので数えない
    await expect(page.locator("a.nav-btn-my")).toHaveCount(visible ? 1 : 0);
  });
}
