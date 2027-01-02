// AI用にコピーした後は、次にすること（AI を開いて貼る）を閉じるまで出す。
// 開くのは AI のトップだけで、コピーした文は URL に載せない
import { test, expect } from "../fixtures.js";
import { openFixedRaceBeforeStart } from "./helpers.js";

test.describe("AI用にコピー: コピーした後の案内", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });
  test.setTimeout(150000);

  async function copy(page, { width = 375, height = 812 } = {}) {
    await page.addInitScript(() => {
      window.__events = [];
      window.gtag = (...args) => window.__events.push(args);
    });
    await page.setViewportSize({ width, height });
    await openFixedRaceBeforeStart(page);
    await page.locator(".ai-copy-btn-banner").click();
    const box = page.locator(".ai-copy-next");
    await expect(box).toContainText("コピーしました");
    return box;
  }

  test("375px: 6秒を過ぎても残り、AI のトップを新しいタブで開き、下部ナビに重ならない", async ({ page }) => {
    const box = await copy(page);
    await expect(box).toContainText("AI を開いて、入力欄に貼り付けてください");
    await expect(box).toContainText("ほかの AI を使う人は、そのアプリに貼り付け");
    await expect(box).toBeFocused();
    for (const [name, href] of [
      ["ChatGPT を開く", "https://chatgpt.com/"],
      ["Gemini を開く", "https://gemini.google.com/app"],
    ]) {
      const link = box.getByRole("link", { name });
      await expect(link).toHaveAttribute("href", href);
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
    await page.waitForTimeout(7000);
    await expect(box).toBeVisible();
    const nav = await page.locator(".race-bottom-nav").boundingBox();
    const rect = await box.boundingBox();
    expect(rect.y + rect.height).toBeLessThanOrEqual(nav.y + 0.5);
  });

  test("375×667: 案内は思考アシストの行が無い分、低い（180px 以下）", async ({ page }) => {
    const box = await copy(page, { width: 375, height: 667 });
    await page.waitForTimeout(500);
    // 目安（根拠なし。行が無いときの実測は約175px、行があると約219px）
    expect((await box.boundingBox()).height).toBeLessThanOrEqual(180);
  });

  test("次のコピーを押したら、コピーできるまで前の「コピーしました」を出さない", async ({ page }) => {
    const box = await copy(page);
    await page.evaluate(() => {
      navigator.clipboard.write = () => new Promise(() => {});
    });
    await page.locator(".ai-copy-card", { hasText: "データだけ" }).click();
    await expect(box).toHaveCount(0);
  });

  test("開くボタンは、どの AI かを ai_copy_open で送る（コピーした文は送らない）", async ({ page }) => {
    const box = await copy(page);
    const popup = page.waitForEvent("popup");
    await box.getByRole("link", { name: "Gemini を開く" }).click();
    await (await popup).close();
    const sent = await page.evaluate(() =>
      window.__events.filter((e) => e[1] === "ai_copy_open").map((e) => e[2]),
    );
    expect(sent).toHaveLength(1);
    expect(sent[0].ai_copy_dest).toBe("gemini");
    expect(sent[0].race_id).toBeTruthy();
    expect(JSON.stringify(sent[0]).length).toBeLessThan(200);
    await expect(box).toBeVisible();
  });

  test("Escape で閉じると、押したコピーのボタンへフォーカスが戻る", async ({ page }) => {
    const box = await copy(page);
    await page.keyboard.press("Escape");
    await expect(box).toHaveCount(0);
    await expect(page.locator(".ai-copy-btn-banner")).toBeFocused();
  });

  test("タブを移ると閉じ、戻っても開き直さない", async ({ page }) => {
    const box = await copy(page);
    const tabs = page.locator(".race-tabs-btn");
    await tabs.nth(1).click();
    await expect(box).toHaveCount(0);
    await tabs.nth(0).click();
    await expect(box).toHaveCount(0);
  });

  test("別のレースへ移ると閉じる", async ({ page }) => {
    const box = await copy(page);
    await page.locator(".race-bottom-nav__btn").first().click();
    await expect(box).toHaveCount(0);
  });

  test("右上のメニューを開くと閉じる（下の項目が箱の裏に入らない）", async ({ page }) => {
    const box = await copy(page);
    await page.locator(".menu-btn").click();
    await expect(page.locator(".submenu")).toBeVisible();
    await expect(box).toHaveCount(0);
  });

  test.describe("Cookie の確認に未回答", () => {
    test.use({ cookieConsent: null });

    test("確認の上に置き、確認を閉じたら下部ナビのすぐ上へ下りる", async ({ page }) => {
      const box = await copy(page);
      const bottom = async () => {
        const rect = await box.boundingBox();
        return rect.y + rect.height;
      };
      const consent = await page.locator(".cookie-consent").boundingBox();
      await expect.poll(bottom).toBeLessThanOrEqual(consent.y + 0.5);
      await page.locator(".cookie-consent__reject").click();
      const nav = await page.locator(".race-bottom-nav").boundingBox();
      await expect.poll(async () => Math.abs((await bottom()) - nav.y)).toBeLessThanOrEqual(0.5);
    });
  });

  test("1440px: 下端の全幅でなく、右下の箱", async ({ page }) => {
    const box = await copy(page, { width: 1440, height: 900 });
    await page.waitForTimeout(500);
    const rect = await box.boundingBox();
    expect(rect.width).toBeLessThanOrEqual(360);
    expect(1440 - (rect.x + rect.width)).toBeLessThanOrEqual(32);
    expect(900 - (rect.y + rect.height)).toBeLessThanOrEqual(32);
  });
});
