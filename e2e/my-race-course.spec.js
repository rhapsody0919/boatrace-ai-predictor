// /my のレースボードの部品「枠別・コース別」（design.md §8 の6）。切り替えの選びは部品の保存の view に残り、個別の4つは中身がある。
// 見出しは訳された名（訳の鍵のままでない）。録画にある若松9R
import { test, expect } from "./fixtures.js";

const RACE = "2026-10-09-20-09";
const KEY = "boatai-user:layout:myRace";

async function open(page, items) {
  await page.addInitScript(({ KEY, items }) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    // 再読み込みでも走る init script が、押した選びを消さないよう、保存が無いときだけ入れる
    if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify({ version: 1, scene: "myRace", items }));
  }, { KEY, items });
  await page.goto(`/my?race=${RACE}`, { waitUntil: "domcontentloaded" });
}

test("切り替えの部品: 見出しは訳された名で、押した指標は保存の view に残り、再読み込みでも保たれる", async ({ page }) => {
  test.slow();
  await open(page, [{ card: "myRace.course.stats" }]);
  const part = page.locator("section.my-part").first();
  await expect(part.locator("h2")).toHaveText("想定コース（枠なり）の成績（直近3期・当地）");
  await expect(part.locator("tbody tr")).toHaveCount(6, { timeout: 60000 });
  await expect(part.getByRole("button", { name: "1着率", exact: true })).toHaveAttribute("aria-pressed", "true");
  await part.getByRole("button", { name: "平均ST", exact: true }).click();
  await expect(part.getByRole("button", { name: "平均ST", exact: true })).toHaveAttribute("aria-pressed", "true");
  // 平均ST は当地の行を持たないので、当地のチップは残して押せなくする（並びが跳ばない）
  await expect(part.getByRole("button", { name: "当地", exact: true })).toBeDisabled();
  const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).items[0], KEY);
  expect(saved).toMatchObject({ card: "myRace.course.stats", view: "avgSt" });
  await page.reload({ waitUntil: "domcontentloaded" });
  const again = page.locator("section.my-part").first();
  await expect(again.getByRole("button", { name: "平均ST", exact: true })).toHaveAttribute("aria-pressed", "true", { timeout: 60000 });
});

test("個別の4つ: 切り替えの無い同じ表が出て、題は指標の名（推移でない）", async ({ page }) => {
  test.slow();
  await open(page, [{ card: "myRace.course.firstRate" }, { card: "myRace.course.avgSt" }]);
  const first = page.locator("section.my-part").nth(0);
  const st = page.locator("section.my-part").nth(1);
  await expect(first.locator("h2")).toHaveText("想定コース（枠なり）の1着率（直近3期）");
  await expect(st.locator("h2")).toHaveText("想定コース（枠なり）の平均 ST（直近3期）");
  await expect(first.locator("tbody tr")).toHaveCount(6, { timeout: 60000 });
  await expect(st.locator("tbody tr")).toHaveCount(6, { timeout: 60000 });
  // 切り替えは出さない。行は選べない
  await expect(first.getByRole("button", { name: "2連率", exact: true })).toHaveCount(0);
  await expect(first.locator("tbody tr[tabindex]")).toHaveCount(0);
});
