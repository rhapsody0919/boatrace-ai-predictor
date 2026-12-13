// 思考アシストのマークシートのマス（MarkGrid）を MarkSheet.jsx から別のファイルへ分けても、押すと候補に入り・外れ、点数が変わること
// （/my のレースボードの買い目の部品に使う前の分け）。例のレースは thinking-assist-fixture.js の 2026-10-06 徳山10R
import { test, expect } from "./fixtures.js";
import { THINKING_ASSIST_RACE, routeThinkingAssistV16 } from "./thinking-assist-fixture.js";

test("マークシートのマスで 1-2-3 を組むと3連単1点、2着の2号艇を外すと0点。2連単では3着の段を押せない", async ({ page }) => {
  await routeThinkingAssistV16(page);
  await page.goto(`/race/${THINKING_ASSIST_RACE}/assist`);
  await page.getByRole("tablist", { name: "見方" }).getByRole("tab", { name: "買い目", exact: true }).click({ timeout: 20000 });
  await page.getByRole("button", { name: "マークシートを開く", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "マークシート" });
  const cell = (boat, pos) => sheet.getByRole("button", { name: `${boat}号艇を${pos}着の候補に` });
  await cell(1, 1).click();
  await cell(2, 2).click();
  await cell(3, 3).click();
  await expect(cell(2, 2)).toHaveAttribute("aria-pressed", "true");
  await expect(sheet.locator(".ta-sheet-sub")).toHaveText("1点");
  await cell(2, 2).click();
  await expect(cell(2, 2)).toHaveAttribute("aria-pressed", "false");
  await expect(sheet.locator(".ta-sheet-sub")).toHaveText("0点");
  await sheet.getByRole("button", { name: "2連単", exact: true }).first().click();
  await expect(cell(3, 3)).toBeDisabled();
});
