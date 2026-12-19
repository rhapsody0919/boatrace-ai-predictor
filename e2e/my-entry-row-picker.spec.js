// /my の出走表の「行を選ぶ」（my-entry-rows/proposal.md §1-4・§7、オーナー 2026-12-15）。押した瞬間に表へ効き、保存されて
// 読み直しても残る。最後の1行は外せない。「全部の行に戻す」で全部に戻る。行を絞ると題の下に「13行中n行」。録画にある若松9R
import { test, expect } from "./fixtures.js";

const RACE = "2026-10-09-20-09";
const KEY = "boatai-user:layout:myRace";

async function open(page, items) {
  await page.addInitScript(({ KEY, items }) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    if (items && !localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify({ version: 1, scene: "myRace", items }));
  }, { KEY, items });
  await page.goto(`/my?race=${RACE}`, { waitUntil: "domcontentloaded" });
}

const stored = (page) => page.evaluate((KEY) => JSON.parse(localStorage.getItem(KEY)).items, KEY);

test("行を外すと表から消えて保存に残り、読み直しても絞ったまま。全部の行に戻せる", async ({ page }) => {
  test.slow();
  await open(page, [{ card: "myRace.entryTable" }]);
  const part = page.locator("section.my-part").first();
  await expect(part.locator(".drt-table")).toBeVisible({ timeout: 60000 });
  const all = await part.locator("tbody tr").count();
  await expect(part.locator(".my-part__sub")).toHaveCount(0);

  await part.getByRole("button", { name: "行を選ぶ" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("heading", { name: "行を選ぶ（13行中13行）" })).toBeVisible();
  await sheet.getByRole("checkbox", { name: "モーター2連率" }).uncheck();
  await expect(sheet.getByRole("heading", { name: "行を選ぶ（13行中12行）" })).toBeVisible();
  await expect(part.locator("tbody tr")).toHaveCount(all - 1);
  expect((await stored(page))[0].indicators).not.toContain("motor");
  await sheet.getByRole("button", { name: "閉じる" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(part.locator(".my-part__sub")).toHaveText("13行中12行");

  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(part.locator(".drt-table")).toBeVisible({ timeout: 60000 });
  await expect(part.locator("tbody tr")).toHaveCount(all - 1);

  await part.getByRole("button", { name: "行を選ぶ" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "全部の行に戻す" }).click();
  await expect(part.locator("tbody tr")).toHaveCount(all);
  expect("indicators" in (await stored(page))[0]).toBe(false);
});

test("最後の1行は外せず、一言を出す", async ({ page }) => {
  test.slow();
  await open(page, [{ card: "myRace.entryTable", indicators: ["winRate"] }]);
  const part = page.locator("section.my-part").first();
  await expect(part.locator(".drt-table")).toBeVisible({ timeout: 60000 });
  await part.getByRole("button", { name: "行を選ぶ" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("checkbox", { name: "級別・勝率" }).click();
  await expect(sheet.getByRole("status")).toHaveText("1行以上を選んでください");
  await expect(sheet.getByRole("checkbox", { name: "級別・勝率" })).toBeChecked();
  await expect(part.locator("tbody tr")).toHaveCount(1);
});
