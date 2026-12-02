// 「AI用にコピー」の渡す範囲で、質問文の書き出しが変わる（G1 作り直し 3/5 の配線）。
// 2/5 の後は範囲によらず「出走表データと龍神レーダーの集計です」になっていた（ファン評価の P2）
import { test, expect } from "../fixtures.js";
import { openFixedRaceBeforeStart } from "./helpers.js";
import { routeAnalogyV16 } from "../analogy-v16-fixture.js";

const LEAD_FULL = "上記はボートレースの出走表データと龍神レーダーの集計です。";
const LEAD_TABLE = "上記はボートレースの出走表データです。";
const DISCLAIMER = "結果を保証するものではありません。AI の回答も同じです。";

async function copyFromBanner(page) {
  const button = page.locator(".ai-copy-btn-banner");
  await expect(button).toBeVisible({ timeout: 15000 });
  await button.click();
  await expect(page.getByRole("status")).toContainText("コピーしました");
  return page.evaluate(() => navigator.clipboard.readText());
}

test.describe("AI用にコピー: 渡す範囲で書き出しが変わる", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("既定（龍神の集計も）は集計の節があり、書き出しも集計を入れたと言い、末尾に断りが付く", async ({ page }) => {
    await routeAnalogyV16(page, { preview: false });
    await openFixedRaceBeforeStart(page);
    const text = await copyFromBanner(page);
    expect(text).toContain("## 龍神レーダーの集計の値");
    expect(text).toContain(LEAD_FULL);
    expect(text).not.toContain(LEAD_TABLE);
    expect(text.split("\n\n").at(-2)).toContain(DISCLAIMER);
  });

  test("出走表データだけを選んでいると、集計の節が無く、書き出しも出走表データだけと言い、断りは付く", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("boatai-user:ai-copy-scope", "table"));
    await routeAnalogyV16(page, { preview: false });
    await openFixedRaceBeforeStart(page);
    const text = await copyFromBanner(page);
    expect(text).not.toContain("## 龍神レーダーの集計の値");
    expect(text).toContain(LEAD_TABLE);
    expect(text).not.toContain("龍神レーダーの集計です");
    expect(text).toContain(DISCLAIMER);
  });
});
