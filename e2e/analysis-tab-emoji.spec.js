import { test, expect } from "./fixtures.js";

// 分析ツールの道具のボタンの頭の絵文字が、言語ごとに別の道具と重ならないこと（ファン評価 2026-11-30: 📊 が出目分布と会場×グレード分析の2つにあった）。
// 例外: 📈 の選手調子と展示タイム推移は、ブログ記事（public/blog/racer-form-guide.md・exhibition-time-trend-guide.md）が
// 「📈 選手調子」「📈 展示タイム推移」を文字どおり引くので、記事を直すまで残す。例外は減らす向きだけ（増やさない）
const ALLOWED_SHARED = ["📈"];
const LANGS = ["", "/en", "/ko", "/zh-TW"];

const sharedHeads = (labels) => {
  const byHead = new Map();
  for (const label of labels) {
    const head = label.trim().split(" ")[0];
    byHead.set(head, [...(byHead.get(head) ?? []), label.trim()]);
  }
  return [...byHead.entries()].filter(([head, ls]) => ls.length > 1 && !ALLOWED_SHARED.includes(head));
};

test("重なりを見つける関数の自己試験", () => {
  expect(sharedHeads(["📊 甲", "📊 乙", "🔧 丙"])).toEqual([["📊", ["📊 甲", "📊 乙"]]]);
  expect(sharedHeads(["📈 甲", "📈 乙"])).toEqual([]);
});

for (const prefix of LANGS) {
  test(`道具の絵文字が重ならない（${prefix || "/ja"}）`, async ({ page }) => {
    await page.goto(`${prefix}/winning-technique?tab=motor`, { waitUntil: "domcontentloaded" });
    const buttons = page.locator(".analysis-tab-btn");
    await expect(buttons).toHaveCount(21);
    // スマホの幅では一覧が閉じていて見えないので、見えるかに依らない textContent で読む
    const labels = await buttons.evaluateAll((els) => els.map((el) => el.textContent ?? ""));
    expect(sharedHeads(labels)).toEqual([]);
  });
}
