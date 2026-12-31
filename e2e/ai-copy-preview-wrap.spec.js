import { test, expect } from "./fixtures.js";

// AI 用コピーの全文の欄は、表の行も含めて横に切れない（375px）
test("375px の全文は、表も折り返して横に切れない", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/race/2026-12-05-12-11");
  await page.locator(".ai-copy-banner__toggle").first().click();
  await page.locator(".ai-copy-banner__preview-toggle").click();
  const preview = page.getByTestId("ai-copy-preview");
  await expect(preview).toContainText("| 項目 |", { timeout: 30000 });
  const cut = await preview.evaluate((el) =>
    [...el.querySelectorAll("pre")].filter((pre) => pre.scrollWidth > pre.clientWidth + 1).length,
  );
  expect(cut).toBe(0);
});
