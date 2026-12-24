// /my の足す板でセットを開いた段に「部品」の字が出ない（並べる単位の呼び名は「パネル」、オーナー 2026-12-04。my-dashboard-panel-name.spec.js はセットの板を開かないので見逃した）。
// 推し活選手派・推し会場派は、選ぶ画面と、選んだ後の中身の見出しの両方を見る
import { test, expect } from "./fixtures.js";

const open = async (page) => {
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:favorites:v1", JSON.stringify({ racers: [4320], venues: [12] }));
  });
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "＋ パネル", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible({ timeout: 20000 });
  return dialog;
};
const card = (dialog, name) => dialog.locator(".my-add-sets__card").filter({ hasText: name });

for (const name of ["軸派", "穴狙い派"]) {
  test(`${name}: 開いた板の見出しと中身に「部品」の字が無く、見出しは「で足すパネル」`, async ({ page }) => {
    const dialog = await open(page);
    await card(dialog, name).click();
    await expect(dialog.getByTestId("my-set-preview").locator("h4")).toHaveText(`${name}で足すパネル`);
    await expect(dialog).not.toContainText("部品");
  });
}

for (const [name, pick] of [["推し活選手派", /4320/], ["推し会場派", "住之江"]]) {
  test(`${name}: 選ぶ画面にも、選んだ後の中身の見出しにも「部品」の字が無い`, async ({ page }) => {
    const dialog = await open(page);
    await card(dialog, name).click();
    await expect(dialog.locator(".my-add-sheet__group")).toBeVisible();
    await expect(dialog).not.toContainText("部品");
    await dialog.getByRole("button", { name: pick, exact: typeof pick === "string" }).click();
    const preview = dialog.getByTestId("my-set-preview");
    await expect(preview.locator("h4")).toContainText("で足すパネル");
    await expect(dialog).not.toContainText("部品");
  });
}
