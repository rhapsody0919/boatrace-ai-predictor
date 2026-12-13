// /my のレースボード「類似レースで多かった3連単」（race-board.md §3 `myRace.bet.similarTop`）。例のレースは thinking-assist-fixture.js の
// 2026-10-06 徳山10R（類似レース63件）。中の見出しを出さない（題は部品の枠）・表・断り・v16 が無い時の一文・類似レースの取得の失敗を見る
import { test, expect } from "./fixtures.js";
import { THINKING_ASSIST_RACE, routeThinkingAssistV16 } from "./thinking-assist-fixture.js";

async function open(page, overrides, extraRoutes = async () => {}) {
  await routeThinkingAssistV16(page, { overrides });
  await extraRoutes();
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:myRace", JSON.stringify({ version: 1, scene: "myRace", items: [{ card: "myRace.bet.similarTop" }] }));
  });
  await page.goto(`/my?race=${THINKING_ASSIST_RACE}`, { waitUntil: "domcontentloaded" });
  // 並びは この部品1つだけ
  return page.locator("section.my-part").first();
}

test("類似レースの3連単の表（63件中n件・オッズ・人気）と断り・思考アシストへの「詳しく」を出し、中に見出しを重ねない", async ({ page }) => {
  const part = await open(page);
  await expect(part.locator("h2")).toHaveText("類似レースでよく出た3連単");
  const rows = part.locator("tbody tr");
  await expect(rows.first()).toBeVisible({ timeout: 30000 });
  await expect(rows.first().locator("td").nth(1)).toHaveText(/^63件中\d+件$/);
  await expect(part.locator(".ta-note").first()).toContainText("件数は類似レース63件のうち");
  await expect(part.locator("h3")).toHaveCount(0);
  await expect(part.locator(".my-bet-sim__disc")).toHaveText("過去レースの傾向と公式のデータを並べています。結果を保証するものではありません。");
  // 「詳しく →」は思考アシストへ
  await expect(part.locator(".my-part__more")).toHaveAttribute("href", "/race/2026-10-06-18-10/assist");
});

test("v16 にこのレースの保存が無い時は、表を出さず一文", async ({ page }) => {
  const part = await open(page, { facts: (body) => ({ ...body, status: "not_saved" }) });
  await expect(part.locator(".my-bet-sim__empty")).toHaveText("このレースは、過去レースの傾向を表示できるデータがありません", { timeout: 30000 });
  await expect(part.locator("table")).toHaveCount(0);
});

test("類似レースの取得に失敗したら、データ取得エラーを出す", async ({ page }) => {
  // 後から足した route が先に当たる（routeThinkingAssistV16 の類似レースの応答を失敗で上書き）
  const part = await open(page, undefined, async () => {
    await page.route("**/api/analogy/similar/**", (route) => route.fulfill({ status: 500, json: { error: "x" } }));
  });
  await expect(part.locator(".inline-fetch-error")).toBeVisible({ timeout: 30000 });
});
