import { test, expect } from "./fixtures.js";

// BOA-1723: 開催日のページ（/races/:date）の title・description に「結果・配当」を入れ、「競艇 結果 昨日」等の語を受ける。
// 中身（全場の結果・配当の一覧）は e2e/races-date-results.spec.js が見る
test("開催日のページの title は「{日付}のボートレース結果・配当」で始まり、description は結果と払戻金を言う", async ({
  page,
}) => {
  await page.goto("/races/2026-10-16", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveTitle(
    /^2026年10月16日\(金\)の競艇結果・配当｜ボートレース全場の3連単・決まり手 - 龍神レーダー$/,
  );
  const description = page.locator('meta[name="description"]');
  await expect(description).toHaveAttribute(
    "content",
    /^2026年10月16日\(金\)の競艇（ボートレース）全場のレース結果と配当の一覧。.*払戻金/,
  );
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://www.boat-ai.jp/races/2026-10-16",
  );
});
