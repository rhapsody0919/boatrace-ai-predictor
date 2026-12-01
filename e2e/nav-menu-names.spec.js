import { test, expect } from "./fixtures.js";

// メニューの名前を行き先の中身に合わせる（導線の点検 2026-12-01、オーナーの決め・wording-editor）。
// 「過去の予想」は日付ごとのレース結果の一覧、「精度分析」はイン崩れ注意度の注意度別の実績で、名前が中身と合わなかった
const CASES = [
  { path: "/accuracy", lang: "", menu: "その他のメニュー", results: "過去のレース結果", record: "イン崩れ注意度の実績" },
  { path: "/en/", lang: "/en", menu: "More menu", results: "Past Race Results", record: "Lane-1 Upset Caution Record" },
];

for (const c of CASES) {
  test(`メニューの名前が行き先の中身と合う（${c.path}）`, async ({ page }) => {
    await page.goto(c.path, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: c.menu }).click();
    const results = page.getByRole("link", { name: c.results });
    await expect(results).toBeVisible();
    await expect(results).toHaveAttribute("href", `${c.lang}/races`);
    const record = page.getByRole("link", { name: c.record });
    await expect(record).toBeVisible();
    await expect(record).toHaveAttribute("href", `${c.lang}/accuracy`);
    // 旧い名前は出さない（「予想」「精度」は中身と合わない）
    await expect(page.getByRole("link", { name: /過去の予想|精度分析|Past Predictions|^📈 Accuracy$/ })).toHaveCount(0);
  });
}

// 分析ツールの formranking は、トップの近道の札と同じ「勝率の変化」で呼ぶ（1つの値に1つの名前、ADR-0108）。
// 中身は約90日前との全国勝率の差で、上がった・下がった両方。次の期の変化とは逆向きの関係なので、
// 「好調・不調・調子・狙い目」や根拠としての使い道を約束する語は出さない（取りまとめの判断・wording-editor 2026-12-01）
test("分析ツールの勝率の変化のタブと説明に、好調・不調・狙い目の語が無い", async ({ page }) => {
  await page.goto("/winning-technique?tab=formranking", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".analysis-tab-btn.active")).toHaveText("↕️ 勝率の変化");
  const main = page.locator("main, #root").first();
  await expect(main).toContainText("本日の勝率の変化について", { timeout: 20000 });
  // 記事の題名をそのまま引くリンク（articleLinkText）は、記事の題名を直すまで残す（wording-editor）
  const text = (await main.innerText()).replace("本日の好調・不調選手ランキングとは？レースを選ばず注目選手を発見する新機能", "");
  expect(text).not.toMatch(/好調|不調|狙い目|根拠として活用/);
});
