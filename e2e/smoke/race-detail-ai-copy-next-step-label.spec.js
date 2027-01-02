// コピーした後の箱の見出しは、何をコピーしたかを言う。開くボタンの計測にも同じ相談の種類と押した場所が付く
import { test, expect } from "../fixtures.js";
import { openFixedRaceBeforeStart, FIXED_RACE_DATE } from "./helpers.js";

test.describe("AI用にコピー: 案内の見出し", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });
  test.setTimeout(150000);

  const title = (page) => page.locator(".ai-copy-next__title");

  async function open(page) {
    await page.addInitScript(() => {
      window.__events = [];
      window.gtag = (...args) => window.__events.push(args);
    });
    await page.setViewportSize({ width: 375, height: 812 });
    await openFixedRaceBeforeStart(page);
    await expect(page.locator(".ai-copy-btn-banner")).toBeVisible({ timeout: 15000 });
  }

  test("カード・質問の例・ページ末尾のボタンで、見出しが押した物になる", async ({ page }) => {
    await open(page);
    await page.locator(".ai-copy-card", { hasText: "展開の相談" }).click();
    await expect(title(page)).toHaveText("「展開の相談」をコピーしました");
    await page.locator(".ai-copy-next__close").click();

    await page.locator(".ai-copy-banner__summary .ai-copy-banner__toggle").click();
    await page.getByRole("button", { name: "1号艇が1着を逃す材料は？" }).click();
    await expect(title(page)).toHaveText("「1号艇が1着を逃す材料は？」をコピーしました");
    await page.locator(".ai-copy-next__close").click();

    await page.locator(".ai-copy-btn-inline").click();
    await expect(title(page)).toHaveText("「展開の相談」をコピーしました");
    const popup = page.waitForEvent("popup");
    await page.getByRole("link", { name: "ChatGPT を開く" }).click();
    await (await popup).close();
    const sent = await page.evaluate(() =>
      window.__events.filter((e) => e[1] === "ai_copy_open").map((e) => e[2]),
    );
    expect(sent).toEqual([
      {
        race_id: `${FIXED_RACE_DATE}-02-08`,
        ai_copy_prompt: "turn",
        ai_copy_place: "inline",
        ai_copy_dest: "chatgpt",
      },
    ]);
  });

  test("結果が確定したレースは「結果つきの出走表」", async ({ page }) => {
    await page.goto("/races/2026-08-11");
    await page.locator(".venue-grid-card--open").first().click();
    await page.locator(".race-card .predict-btn").first().click();
    await page.getByRole("button", { name: "AI用に結果つきでコピー" }).click();
    await page.getByRole("button", { name: "結果つきでコピー", exact: true }).click();
    await expect(title(page)).toHaveText("「結果つきの出走表」をコピーしました", { timeout: 30000 });
  });
});
