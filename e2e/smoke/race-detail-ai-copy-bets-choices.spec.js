// 「AI用にコピー」の買い目の相談は、「変える」の中で券種・形・点数・狙いを選べ、選んだ値がコピーの文に入り、覚えられる（オーナー 2026-12-08）
import { test, expect } from "../fixtures.js";
import { openFixedRaceBeforeStart } from "./helpers.js";
import { routeAnalogyV16 } from "../analogy-v16-fixture.js";

const group = (page, name) => page.getByRole("radiogroup", { name });

async function openBets(page) {
  await page.setViewportSize({ width: 375, height: 812 });
  await routeAnalogyV16(page, { preview: false });
  await openFixedRaceBeforeStart(page);
  await expect(page.locator(".ai-copy-btn-banner")).toBeVisible({ timeout: 15000 });
  await page.locator(".ai-copy-banner__summary .ai-copy-banner__toggle").click();
  await expect(group(page, "券種")).toHaveCount(0); // 軸の相談（既定）では出さない
  await page.getByRole("radio", { name: "買い目の相談" }).click();
}

async function copied(page) {
  await page.locator(".ai-copy-btn-banner").click();
  await expect(page.getByRole("status")).toContainText("コピーしました");
  return page.evaluate(() => navigator.clipboard.readText());
}

test.describe("AI用にコピー: 買い目の相談の選び", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("券種・形・点数・狙いを選ぶと、その値で買い目を求める文になり、開き直しても覚えている", async ({ page }) => {
    test.setTimeout(120000);
    await openBets(page);
    for (const name of ["券種", "形", "点数", "狙い"]) await expect(group(page, name)).toBeVisible();
    await expect(group(page, "券種").getByRole("radio", { name: "3連単" })).toHaveAttribute("aria-checked", "true");
    await group(page, "券種").getByRole("radio", { name: "2連複" }).click();
    await group(page, "形").getByRole("radio", { name: "フォーメーション" }).click();
    await group(page, "点数").getByRole("radio", { name: "12点" }).click();
    await group(page, "狙い").getByRole("radio", { name: "穴" }).click();
    const text = await copied(page);
    expect(text).toContain("2連複の買い目をフォーメーションで組んでください。点数は12点以内です。");
    expect(text).toContain("穴の組み立てにしてください");
    expect(text).toContain("結果を保証するものではありません");

    await page.reload();
    await expect(page.locator(".ai-copy-btn-banner")).toBeVisible({ timeout: 15000 });
    await page.locator(".ai-copy-banner__summary .ai-copy-banner__toggle").click();
    await page.getByRole("radio", { name: "買い目の相談" }).click();
    await expect(group(page, "券種").getByRole("radio", { name: "2連複" })).toHaveAttribute("aria-checked", "true");
    await expect(group(page, "狙い").getByRole("radio", { name: "穴" })).toHaveAttribute("aria-checked", "true");
  });

  test("単勝では形を選ばせず文にも入れない。3連単のボックスでは5点を選べない", async ({ page }) => {
    await openBets(page);
    await group(page, "形").getByRole("radio", { name: "ボックス" }).click();
    await expect(group(page, "点数").getByRole("radio", { name: "5点" })).toHaveCount(0);
    await group(page, "券種").getByRole("radio", { name: "単勝" }).click();
    await expect(group(page, "形")).toHaveCount(0);
    const text = await copied(page);
    expect(text).toContain("単勝の買い目を組んでください。");
    expect(text).not.toContain("ボックスで");
  });
});
