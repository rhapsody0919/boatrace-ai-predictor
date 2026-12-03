// 「AI用にコピー」の、結果つきでコピー（G1 作り直し 5/5）:
// 結果が確定したレースで「結果つきでコピー」が出る・押すと着順と払戻金が入る・結果前は今の帯のまま・開いただけで取得が増えない
import { test, expect } from "../fixtures.js";
import { FIXED_RACE_ID, openFixedRaceBeforeStart } from "./helpers.js";
import { routeAnalogyV16 } from "../analogy-v16-fixture.js";

// 結果が確定したままの固定のレース（戸田8R）を開く
async function openFinished(page, { scope = null } = {}) {
  await page.addInitScript(
    ([s]) => {
      localStorage.setItem("boatai-language", "ja");
      if (s) localStorage.setItem("boatai-user:ai-copy-scope", s);
    },
    [scope],
  );
  await routeAnalogyV16(page, { preview: false });
  await page.goto(`/race/${FIXED_RACE_ID}`);
  await expect(page.locator(".race-result")).toBeVisible({ timeout: 20000 });
}

// 帯は閉じた形が標準。開くと「結果つきでコピー」が出る
async function openBand(page) {
  await page.getByRole("button", { name: "AI用に結果つきでコピー" }).click();
}

test.describe("AI用にコピー: 結果つきでコピー", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });
  test.setTimeout(150000);

  test("結果が確定したレースでは、帯の代わりに閉じた「AI用に結果つきでコピー」を出し、既定は閉じている", async ({ page }) => {
    await openFinished(page);
    const toggle = page.getByRole("button", { name: "AI用に結果つきでコピー" });
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("button", { name: "結果つきでコピー", exact: true })).toHaveCount(0);
    // 閉じた形は低い（前は約165px。開閉の1行だけ）
    expect((await page.locator(".ai-copy-result").boundingBox()).height).toBeLessThan(90);
    // 未確定の帯・ページ末尾のボタンは出ない
    await expect(page.locator(".ai-copy-banner")).toHaveCount(0);
    await expect(page.locator(".ai-copy-btn-inline")).toHaveCount(0);
  });

  test("開くと「結果つきでコピー」が押せ、1行の説明と年齢の断りが出る", async ({ page }) => {
    await openFinished(page);
    await openBand(page);
    await expect(page.getByRole("button", { name: "AI用に結果つきでコピー" })).toHaveAttribute("aria-expanded", "true");
    const button = page.getByRole("button", { name: "結果つきでコピー", exact: true });
    await expect(button).toBeVisible();
    await expect(button).toBeEnabled();
    await expect(page.locator(".ai-copy-result")).toContainText(
      "結果と払戻金を付けてコピーします。AI と材料と結果を見比べられます",
    );
    expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await expect(page.locator(".ai-copy-result")).toContainText("日本国内に住む20歳以上");
  });

  test("開閉は締切前の帯と共有せず、保存もしない", async ({ page }) => {
    await openFinished(page);
    await openBand(page);
    await expect(page.getByRole("button", { name: "結果つきでコピー", exact: true })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("boatai-user:ai-copy-open"))).toBeNull();
    // 開き直しても閉じた形に戻る
    await page.reload();
    await expect(page.locator(".race-result")).toBeVisible({ timeout: 60000 });
    await expect(page.getByRole("button", { name: "AI用に結果つきでコピー" })).toHaveAttribute("aria-expanded", "false");
  });

  test("押すと、出走表データ・龍神の集計・着順・決まり手・払戻金・見比べる質問・断りがコピーされる", async ({ page }) => {
    await openFinished(page);
    await openBand(page);
    await page.getByRole("button", { name: "結果つきでコピー", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("コピーしました", { timeout: 30000 });
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toContain("ボートレース出走表データ（戸田 第8レース）");
    expect(text).toContain("## 龍神レーダーの集計の値");
    expect(text).toContain("## 結果と払戻金");
    expect(text).toMatch(/- 着順: 1着 \d号艇 .+ \/ 2着 \d号艇 /);
    expect(text).toMatch(/- 決まり手: /);
    expect(text).toMatch(/- 払戻金:\n {2}- 3連単: \d(-\d){2} ¥[\d,]+/);
    expect(text).toContain("上記はボートレースの出走表データと龍神レーダーの集計、そのレースの結果と払戻金です。");
    expect(text).toContain("材料と結果を見比べて、材料どおりだった点と違った点をデータに沿って並べてください。");
    expect(text).toContain("結果の原因は断定しないでください。");
    expect(text).toContain("※過去の実績の値で、結果を保証するものではありません。");
    // 予想・買い目・因果の断定を AI に求める文を入れない
    expect(text).not.toMatch(/予想してください|買うべき|おすすめ|何が効いた/);
    // 結果の節は質問の前（質問が最後に来る）
    expect(text.indexOf("## 結果と払戻金")).toBeLessThan(text.indexOf("材料と結果を見比べて"));
  });

  test("渡す範囲が「出走表データだけ」なら、龍神の集計は入らず、書き出しもそれに合わせる", async ({ page }) => {
    await openFinished(page, { scope: "table" });
    await openBand(page);
    await page.getByRole("button", { name: "結果つきでコピー", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("コピーしました", { timeout: 30000 });
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).not.toContain("## 龍神レーダーの集計の値");
    expect(text).toContain("## 結果と払戻金");
    expect(text).toContain("上記はボートレースの出走表データと、そのレースの結果と払戻金です。");
  });

  test("結果の前のレースでは出ず、今の帯のまま", async ({ page }) => {
    await openFixedRaceBeforeStart(page);
    await expect(page.locator(".ai-copy-btn-banner")).toBeVisible({ timeout: 15000 });
    await expect(page.locator(".ai-copy-result")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "AI用に結果つきでコピー" })).toHaveCount(0);
  });

  test("ページを開いただけでは取得が増えず、押したときに取る", async ({ page }) => {
    const calls = { facts: 0, exhibition: 0 };
    page.on("request", (req) => {
      const url = req.url();
      if (url.includes("/api/analogy/facts/") && url.includes("stage=exhibition")) calls.facts += 1;
      if (url.includes("race_original_exhibition")) calls.exhibition += 1;
    });
    await openFinished(page);
    await expect(page.getByRole("button", { name: "AI用に結果つきでコピー" })).toBeVisible();
    await page.waitForTimeout(2500);
    expect(calls).toEqual({ facts: 0, exhibition: 0 });

    // 開いただけでも取得は増えない。押したときに取る
    await openBand(page);
    await page.waitForTimeout(2500);
    expect(calls).toEqual({ facts: 0, exhibition: 0 });
    await page.getByRole("button", { name: "結果つきでコピー", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("コピーしました", { timeout: 30000 });
    expect(calls.facts).toBeGreaterThanOrEqual(1);
    expect(calls.exhibition).toBeGreaterThanOrEqual(1);
  });
});
