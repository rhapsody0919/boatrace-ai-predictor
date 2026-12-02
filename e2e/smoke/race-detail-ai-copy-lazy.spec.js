// 「AI用にコピー」の龍神の集計は、ページを開いただけでは取らず、押したとき・全文を開いたときに取る（G1 作り直し 1/5）。
// 帯がページを開いたときに取ると、ボットが1ページずつ開くだけで呼び出しが増えるため
import { test, expect } from "../fixtures.js";
import { openFixedRaceBeforeStart } from "./helpers.js";
import { routeAnalogyV16 } from "../analogy-v16-fixture.js";

// 帯が取る龍神の集計の呼び出しを数える（facts は展示の stage。龍神ソナーのタブを開かない限り他は取らない）
function countResearchCalls(page) {
  const calls = { facts: 0 };
  page.on("request", (req) => {
    const url = req.url();
    if (url.includes("/api/analogy/facts/") && url.includes("stage=exhibition")) calls.facts += 1;
  });
  return calls;
}

test.describe("AI用にコピー: 龍神の集計は押したときだけ取る", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("ページを開いただけでは帯は龍神の集計を取らず、押すと取ってコピーに入る", async ({ page }) => {
    await routeAnalogyV16(page, { preview: false });
    const calls = countResearchCalls(page);
    await openFixedRaceBeforeStart(page);
    const button = page.locator(".ai-copy-btn-banner");
    // 帯は集計の取得を待たずに出る
    await expect(button).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(1500);
    expect(calls.facts).toBe(0);

    await button.click();
    await expect(page.getByRole("status")).toContainText("コピーしました");
    expect(calls.facts).toBeGreaterThanOrEqual(1);
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toContain("## 龍神レーダーの集計の値");
    expect(text).toMatch(/\n出典: 龍神レーダー /);
  });

  test("全文を開いたときに取り、取れるまでは「読み込み中」を出す", async ({ page }) => {
    // 全文は「変える」を開いた中にある（G1 作り直し 3/5）。開いた状態から始める
    await page.addInitScript(() => localStorage.setItem("boatai-user:ai-copy-open", "open"));
    await routeAnalogyV16(page, { preview: false });
    const calls = countResearchCalls(page);
    await openFixedRaceBeforeStart(page);
    await expect(page.locator(".ai-copy-btn-banner")).toBeVisible({ timeout: 15000 });
    expect(calls.facts).toBe(0);
    await page.getByRole("button", { name: "コピーされる全文を見る" }).click();
    const preview = page.getByTestId("ai-copy-preview");
    await expect(preview).toContainText("## 龍神レーダーの集計の値");
    await expect(page.getByText("龍神の集計を読み込み中…")).toHaveCount(0);
    expect(calls.facts).toBeGreaterThanOrEqual(1);
  });

  test("集計の取得が失敗しても、コピーでき、取れなかった節を1行で断る", async ({ page }) => {
    await routeAnalogyV16(page, { preview: false });
    await page.route("**/api/analogy/facts/**", (route) =>
      new URL(route.request().url()).searchParams.get("stage") === "exhibition"
        ? route.fulfill({ status: 500, json: { error: "test" } })
        : route.fallback(),
    );
    await openFixedRaceBeforeStart(page);
    const button = page.locator(".ai-copy-btn-banner");
    await expect(button).toBeVisible({ timeout: 15000 });
    await button.click();
    await expect(page.getByRole("status")).toContainText("コピーしました");
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toContain("取得できなかったため入れていない集計");
  });
});
