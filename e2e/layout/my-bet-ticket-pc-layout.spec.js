// /my のレースボードの買い目（マークシート）の PC の2ペイン（案1.5 の C）。部品の本体が 880px 以上（全幅）なら左に組む所と券種で比べる、右に式・オッズ・注記。
// 部品が狭い（1/2 以下）なら今まで通り縦。例のレースは thinking-assist-fixture.js の徳山10R
import { test, expect } from "../fixtures.js";
import { THINKING_ASSIST_RACE, routeThinkingAssistV16 } from "../thinking-assist-fixture.js";

test("/my の買い目: 広い部品は左右の2ペイン、狭い部品は縦に並ぶ", async ({ page }) => {
  test.skip(page.viewportSize().width < 1200, "PC（1200px 以上）の決まり");
  await routeThinkingAssistV16(page);
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:myRace", JSON.stringify({ version: 1, scene: "myRace", items: [{ card: "myRace.bet.ticket" }] }));
  });
  await page.goto(`/my?race=${THINKING_ASSIST_RACE}`, { waitUntil: "domcontentloaded" });
  const part = page.getByTestId("my-race-bet-ticket");
  await expect(part.locator(".my-bet-ticket__pick")).toBeVisible({ timeout: 30000 });
  // 1-23-234 を組む（0点の間は券種で比べる表が出ない）
  const cell = (b, pos) => part.getByRole("button", { name: `${b}号艇を${pos}着の候補に` });
  await cell(1, 1).click();
  for (const b of [2, 3]) await cell(b, 2).click();
  for (const b of [2, 3, 4]) await cell(b, 3).click();
  const pick = part.locator(".my-bet-ticket__pick");
  const side = part.locator(".my-bet-ticket__right");
  const compare = part.locator(".my-bet-ticket__compare");
  const style = await page.addStyleTag({ content: ".my-part{width:1344px !important;max-width:none !important;justify-self:start !important}" });
  await expect.poll(async () => (await side.boundingBox()).x, "全幅: 右のペインが組む所の右").toBeGreaterThan((await pick.boundingBox()).x + (await pick.boundingBox()).width - 1);
  expect((await side.boundingBox()).y, "全幅: 2つのペインは同じ高さから").toBeLessThan((await pick.boundingBox()).y + 40);
  // 券種で比べる（操作）は左の組む所の下、右は式・オッズ
  await expect(compare).toBeVisible();
  expect((await compare.boundingBox()).x, "全幅: 比べる表は左のペイン").toBeLessThan((await side.boundingBox()).x);
  await style.evaluate((el) => el.remove());
  await page.addStyleTag({ content: ".my-part{width:692px !important;max-width:none !important;justify-self:start !important}" });
  await expect.poll(async () => (await part.locator(".my-bet-ticket__summary").boundingBox()).y, "1/2: 式・オッズは組む所の下").toBeGreaterThan((await pick.boundingBox()).y + (await pick.boundingBox()).height - 1);
});
