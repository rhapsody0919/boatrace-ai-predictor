import { test, expect } from "./fixtures.js";

// メニューの名前を行き先の中身に合わせる（導線の点検 2026-12-01、オーナーの決め・wording-editor）。
// 「過去の予想」は日付ごとのレース結果の一覧、「精度分析」はイン崩れ注意度の注意度別の実績で、名前が中身と合わなかった
const CASES = [
  { path: "/accuracy", lang: "", menu: "その他のメニュー", results: "過去のレース結果", record: "イン崩れ注意度の実績" },
  { path: "/en/", lang: "/en", menu: "More menu", results: "Past Race Results", record: "Lane-1 Upset Results" },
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
