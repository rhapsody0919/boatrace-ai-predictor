// 「AI用にコピー」の帯の見た目（G1 作り直し 3/5）: 閉じた形が標準・「変える」の開閉と覚え・質問の例・範囲・44px・ダークの色
import { test, expect } from "../fixtures.js";
import { openFixedRaceBeforeStart } from "./helpers.js";
import { routeAnalogyV16 } from "../analogy-v16-fixture.js";

const OPEN_KEY = "boatai-user:ai-copy-open";
const CLOSED_HEIGHT_MAX = 190; // 目安（モックは約175px、今の帯は約178px。根拠は「タブを押し下げない」だけ）

async function openRace(page, { viewport = { width: 375, height: 812 } } = {}) {
  await page.setViewportSize(viewport);
  await routeAnalogyV16(page, { preview: false });
  await openFixedRaceBeforeStart(page);
  await expect(page.locator(".ai-copy-btn-banner")).toBeVisible({ timeout: 15000 });
}
const toggle = (page) => page.locator(".ai-copy-banner__summary .ai-copy-banner__toggle");

test.describe("AI用にコピー: 帯の見た目", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("閉じた形が標準で、使い方の1行と今の設定の1行が出て、帯は低く、タブが1画面目に残る", async ({ page }) => {
    await openRace(page);
    const banner = page.locator(".ai-copy-banner");
    await expect(banner).toContainText("ChatGPT・Gemini などの AI に貼って、続けて質問できます");
    await expect(banner).toContainText("龍神の集計も・軸の相談");
    await expect(banner).not.toContainText("あなたのAIに聞ける！");
    await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("radiogroup")).toHaveCount(0);
    const box = await banner.boundingBox();
    expect(box.height).toBeLessThanOrEqual(CLOSED_HEIGHT_MAX);
    // 帯の下には思考アシストの入口の行だけがあってタブが続く（質問の例などで押し下げない。測ると約77px）
    const tab = await page.locator(".race-tabs-btn").first().boundingBox();
    expect(tab.y - (box.y + box.height)).toBeLessThanOrEqual(120);
  });

  test("展示の札は展示の前後に合い、展示前のときだけ「開いた中」に展示の注意が出る", async ({ page }) => {
    await openRace(page);
    const badge = page.locator(".ai-copy-banner__badge");
    const label = (await badge.textContent()).trim();
    expect(["展示前", "展示反映済み"]).toContain(label);
    await toggle(page).click();
    const note = page.getByText("展示の前なので展示の行は空です。展示が出た後にコピーし直すと入ります");
    await expect(note).toHaveCount(label === "展示前" ? 1 : 0);
  });

  test("「変える」を開くと範囲・質問・質問の例・全文・断りと20歳以上の1行が出て、開閉は覚えられる", async ({ page }) => {
    await openRace(page);
    await toggle(page).click();
    await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
    expect(await page.evaluate((k) => localStorage.getItem(k), OPEN_KEY)).toBe("open");
    const banner = page.locator(".ai-copy-banner");
    await expect(page.getByRole("radio", { name: "出走表データだけ" })).toBeVisible();
    await expect(page.getByRole("radio", { name: "龍神の集計も" })).toHaveAttribute("aria-checked", "true");
    for (const name of ["軸の相談", "買い目の相談", "展開の相談"])
      await expect(page.getByRole("radio", { name })).toBeVisible();
    await expect(page.getByRole("radio", { name: "データだけ", exact: true })).toBeVisible();
    await expect(banner).toContainText("この質問でコピー");
    await expect(banner).toContainText("結果を保証するものではありません");
    await expect(banner).toContainText("日本国内に住む20歳以上");
    // 予算・点数の欄は置かない
    await expect(banner.getByRole("textbox")).toHaveCount(0);
    await page.reload();
    await expect(page.locator(".ai-copy-btn-banner")).toBeVisible({ timeout: 15000 });
    await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
    await toggle(page).click();
    expect(await page.evaluate((k) => localStorage.getItem(k), OPEN_KEY)).toBe("closed");
    await page.reload();
    await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
  });

  test("質問の例を押すと、その質問付きでコピーされる（型の依頼ではなく例の質問）", async ({ page }) => {
    await openRace(page);
    await toggle(page).click();
    await page.getByRole("button", { name: "1号艇が1着を逃す材料は？" }).click();
    await expect(page.getByRole("status")).toContainText("コピーしました");
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toContain("龍神レーダーの集計です。1号艇が1着を逃す材料は？");
    expect(text).not.toContain("軸を自分で決めるための材料");
    expect(text).toContain("結果を保証するものではありません");
  });

  test("渡す範囲を替えると今の設定の1行が変わり、コピーの書き出しも変わる", async ({ page }) => {
    await openRace(page);
    await toggle(page).click();
    await page.getByRole("radio", { name: "出走表データだけ" }).click();
    await expect(page.locator(".ai-copy-banner__summary")).toContainText("出走表データだけ・軸の相談");
    await page.locator(".ai-copy-btn-banner").click();
    await expect(page.getByRole("status")).toContainText("コピーしました");
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toContain("上記はボートレースの出走表データです。");
    expect(text).not.toContain("## 龍神レーダーの集計の値");
  });

  test("押せる物は高さ44px以上（開いた形）", async ({ page }) => {
    await openRace(page);
    await toggle(page).click();
    const heights = await page.locator(".ai-copy-banner").evaluate((banner) =>
      [...banner.querySelectorAll("button")].map((b) => ({
        name: b.textContent.trim().slice(0, 12),
        h: b.getBoundingClientRect().height,
      })),
    );
    expect(heights.length).toBeGreaterThanOrEqual(10);
    expect(heights.filter((x) => x.h < 43.5)).toEqual([]);
  });

  test("ダークでは青い文字が primary-400、ライトでは primary-700", async ({ page }) => {
    await openRace(page);
    const color = () => toggle(page).evaluate((el) => getComputedStyle(el).color);
    await page.emulateMedia({ colorScheme: "dark" });
    await expect.poll(color).toBe("rgb(56, 189, 248)");
    await page.emulateMedia({ colorScheme: "light" });
    await expect.poll(color).toBe("rgb(3, 105, 161)");
  });
});
