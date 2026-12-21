// /my のレースボード「万舟の割合（同じ級の並び・類似レース）」（race-board.md §3 `myRace.bet.manshu`）。例のレースは thinking-assist-fixture.js の
// 2026-10-06 徳山10R（準優勝戦。同じ級の並び NCR 112件・類似レース63件）。中の見出しを出さない・棒は（全国 n%）つき・v16 が無い時の一文・scenario の取得の失敗を見る
import { test, expect } from "./fixtures.js";
import { THINKING_ASSIST_RACE, routeThinkingAssistV16 } from "./thinking-assist-fixture.js";

async function open(page, overrides, extraRoutes = async () => {}) {
  await routeThinkingAssistV16(page, { overrides });
  await extraRoutes();
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:myRace", JSON.stringify({ version: 1, scene: "myRace", items: [{ card: "myRace.bet.manshu" }] }));
  });
  await page.goto(`/my?race=${THINKING_ASSIST_RACE}`, { waitUntil: "domcontentloaded" });
  // 並びは この部品1つだけ
  return page.locator("section.my-part").first();
}

test("同じ級の並びと類似レースの棒を（全国 n%）つきで出し、中に見出しを重ねない", async ({ page }) => {
  const part = await open(page);
  await expect(part.locator("h2")).toHaveText("万舟の割合（3連単1万円以上）");
  await expect(part.locator(".my-part__more")).toHaveAttribute("href", "/race/2026-10-06-18-10/assist");
  await expect(part.locator(".my-bet-manshu__disc")).toHaveText("過去の実績の割合で、今日の結果を保証するものではありません。");
  const labels = part.locator(".ta-bar-label");
  await expect(labels.first()).toBeVisible({ timeout: 30000 });
  await expect(labels).toHaveCount(2);
  await expect(labels.first()).toContainText(/112件/);
  await expect(labels.first()).toContainText(/（全国 \d+%）/);
  await expect(labels.nth(1)).toContainText("類似レース63件");
  await expect(part.locator(".ta-note").first()).toContainText("太い点線＝全国の全レース");
  await expect(part.locator("h3")).toHaveCount(0);
});

test("v16 にこのレースの保存が無い時は、棒を出さず一文", async ({ page }) => {
  const part = await open(page, { facts: (body) => ({ ...body, status: "not_saved" }) });
  await expect(part.getByTestId("my-race-bet-manshu")).toHaveText("このレースは、過去レースの傾向を表示できるデータがありません", { timeout: 30000 });
  await expect(part.locator(".ta-bar")).toHaveCount(0);
});

test("scenario の取得に失敗したら、データ取得エラーを出す（「無い」にしない）", async ({ page }) => {
  // 後から足した route が先に当たる
  const part = await open(page, undefined, async () => {
    await page.route("**/api/analogy/scenario/**", (route) => route.fulfill({ status: 500, json: { error: "x" } }));
  });
  await expect(part.locator(".inline-fetch-error")).toBeVisible({ timeout: 30000 });
});
