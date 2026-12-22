// /my のレースボードの部品「期別の成績（指標を切り替え）」。選んだ指標は部品の保存の view に残り、再読み込みでも保たれる。
// 切り替えると図の札（題の下の aria-label）が替わる。個別の4つは切り替えの無い表のまま残る。録画にある若松9R
import { test, expect } from "./fixtures.js";

const RACE = "2026-10-09-20-09";
const KEY = "boatai-user:layout:myRace";

async function open(page, items) {
  await page.addInitScript(({ KEY, items }) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify({ version: 1, scene: "myRace", items }));
  }, { KEY, items });
  await page.goto(`/my?race=${RACE}`, { waitUntil: "domcontentloaded" });
}

test("期別の切り替え: 見出しは訳された名で、押した指標で図の札が替わり、保存の view に残る", async ({ page }) => {
  test.slow();
  await open(page, [{ card: "myRace.period.trend" }]);
  const part = page.locator("section.my-part").first();
  await expect(part.locator("h2").first()).toHaveText("期別の成績（指標を切り替え）");
  const win = part.getByRole("button", { name: "全国勝率", exact: true });
  await expect(win).toHaveAttribute("aria-pressed", "true", { timeout: 60000 });
  const before = await part.locator("section.rcpl").getAttribute("aria-label");
  await part.getByRole("button", { name: "全国3連率", exact: true }).click();
  await expect(part.getByRole("button", { name: "全国3連率", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(win).toHaveAttribute("aria-pressed", "false");
  expect(await part.locator("section.rcpl").getAttribute("aria-label")).not.toBe(before);
  const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).items[0], KEY);
  expect(saved).toMatchObject({ card: "myRace.period.trend", view: "top3Rate" });
  await page.reload({ waitUntil: "domcontentloaded" });
  const again = page.locator("section.my-part").first();
  await expect(again.getByRole("button", { name: "全国3連率", exact: true })).toHaveAttribute("aria-pressed", "true", { timeout: 60000 });
});

test("期別の個別の4つ: 切り替えは出さない（1つずつ見る人のため、残す）", async ({ page }) => {
  test.slow();
  await open(page, [{ card: "myRace.period.top2Rate" }]);
  const part = page.locator("section.my-part").first();
  await expect(part.locator("section.rcpl")).toBeVisible({ timeout: 60000 });
  await expect(part.getByRole("button", { name: "全国3連率", exact: true })).toHaveCount(0);
});
