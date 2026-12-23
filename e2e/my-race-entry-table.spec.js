// /my のレースボードの部品「出走表」（design.md §8 の 4.、オーナー 2026-12-15・12-17）。中身はレース詳細のデータ出走表のまま、
// 見出しと案内のリンクは出さず（題は部品の枠）、6艇の中の1〜3位を金の濃さ3段で塗る（/my だけ。my-entry-rows/proposal.md §8）。
// 選んだ行（保存の indicators）だけを表の順のまま描く。足す板の頭の「出走表」のまとまりから足せる（行を選ぶ板と一緒に出した、2026-12-19）。録画にある若松9R
import { test, expect } from "./fixtures.js";

const RACE = "2026-10-09-20-09";
const KEY = "boatai-user:layout:myRace";

async function open(page, items) {
  await page.addInitScript(({ KEY, items }) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    if (items) localStorage.setItem(KEY, JSON.stringify({ version: 1, scene: "myRace", items }));
  }, { KEY, items });
  await page.goto(`/my?race=${RACE}`, { waitUntil: "domcontentloaded" });
}

const rowOf = (part, label) => part.locator("tbody tr", { has: part.page().locator(".drt-label-full", { hasText: label }) });

test("保存にある出走表を描き、1〜3位を塗り、色を付けない行は塗らない。題は部品の枠だけ", async ({ page }) => {
  test.slow();
  await open(page, [{ card: "myRace.entryTable" }]);
  const part = page.locator("section.my-part").first();
  await expect(part.locator("h2")).toHaveText("出走表");
  await expect(part.locator(".drt-table")).toBeVisible({ timeout: 60000 });
  // 見出し「データ出走表」と案内のリンクは部品の中に出さない
  await expect(part.locator(".drt-title")).toHaveCount(0);
  await expect(part.locator(".drt-guide-links")).toHaveCount(0);
  // 勝率の行: 1位は必ずあり、塗るのは3位までの艇（同じ値は同じ順位なので3艇を超えることがある）
  const winRate = rowOf(part, "級別・勝率");
  await expect(winRate.locator("td.my-entry-rank-1").first()).toBeVisible({ timeout: 30000 });
  const ranked = await winRate.locator('td[class*="my-entry-rank-"]').count();
  expect(ranked).toBeGreaterThanOrEqual(3);
  expect(ranked).toBeLessThan(6);
  // 読み上げは「1位」等の字（色だけに頼らない）
  await expect(winRate.locator("td.my-entry-rank-1 .my-entry-table__sr").first()).toHaveText("1位");
  // 想定コース1着率（1号艇の言い換え）は塗らない
  await expect(rowOf(part, "想定コース1着率").locator('td[class*="my-entry-rank-"]')).toHaveCount(0);
  // 凡例は表の上。色の段と金の枠の見本、色の無い行・枠の決まりは「?」
  await expect(part.locator(".my-entry-table__legend")).toContainText("6艇の中の1〜3位（濃いほど上）");
  await expect(part.locator(".my-entry-table__legend")).toContainText("1着との関係を確かめた1位");
  await expect(part.locator(".my-entry-table__legend .term-hint__button")).toHaveCount(1);
  expect(await part.locator(".my-entry-table__legend").evaluate((el) => el.compareDocumentPosition(el.parentElement.querySelector(".drt-table")) & Node.DOCUMENT_POSITION_FOLLOWING)).toBeTruthy();
  await expect(part.locator(".drt-note")).toContainText("保証");
});

test("選んだ艇の列でも、1位の色の上の金の枠は消えない", async ({ page }) => {
  test.slow();
  await page.addInitScript(({ KEY }) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem(KEY, JSON.stringify({ version: 1, scene: "myRace", items: [{ card: "myRace.entryTable" }] }));
  }, { KEY });
  // 録画の若松9R は ST安定度で 2・3・5号艇が同じ ±0.09 の1位（金の枠）。3号艇の列を選ぶ
  await page.goto(`/my?race=${RACE}&boat=3`, { waitUntil: "domcontentloaded" });
  const part = page.locator("section.my-part").first();
  const cell = rowOf(part, "ST安定度").locator("td.drt-best.drt-selected");
  await expect(cell).toHaveCount(1, { timeout: 60000 });
  // 左右の線 2本と枠 1px の3つの影（地の影を外す規則が枠まで消さない）
  expect((await cell.evaluate((el) => getComputedStyle(el).boxShadow)).split("inset").length - 1).toBe(3);
});

test("選んだ行（indicators）だけを、表の順のまま描く", async ({ page }) => {
  test.slow();
  await open(page, [{ card: "myRace.entryTable", indicators: ["motor", "winRate"] }]);
  const part = page.locator("section.my-part").first();
  await expect(part.locator(".drt-table")).toBeVisible({ timeout: 60000 });
  await expect(part.locator("tbody tr")).toHaveCount(2);
  await expect(part.locator("tbody tr").first().locator(".drt-label-full")).toHaveText("級別・勝率");
});

test("足す板の頭の「出走表」のまとまりから足せる", async ({ page }) => {
  test.slow();
  await open(page, null);
  await expect(page.getByTestId("my-race-board")).toBeVisible({ timeout: 20000 });
  await page.getByRole("tablist").getByRole("button", { name: "＋ パネル" }).click();
  await expect(page.getByRole("dialog").locator(".my-add-sheet__group").first()).toHaveText("出走表");
  const opt = page.getByRole("dialog").locator('[data-card="myRace.entryTable"]');
  await expect(opt).toHaveCount(1);
  await opt.click();
  await page.getByRole("dialog").getByRole("button", { name: "決定" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("section.my-part", { has: page.locator("h2", { hasText: /^出走表$/ }) }).locator(".drt-table")).toBeVisible({ timeout: 60000 });
});
