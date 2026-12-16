// /my のレースボード「買い目（マークシート・券種で比べる）」（race-board.md §3 `myRace.bet.ticket`）。例のレースは thinking-assist-fixture.js の
// 2026-10-06 徳山10R。マスで組む・式と点数と合成オッズ・組ごとのオッズと人気・券種で比べる・予算の欄が無い・思考アシストと同じ買い目（sessionStorage）を見る
import { test, expect } from "./fixtures.js";
import { THINKING_ASSIST_RACE, routeThinkingAssistV16 } from "./thinking-assist-fixture.js";

async function open(page) {
  await routeThinkingAssistV16(page);
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:myRace", JSON.stringify({ version: 1, scene: "myRace", items: [{ card: "myRace.bet.ticket" }] }));
  });
  await page.goto(`/my?race=${THINKING_ASSIST_RACE}`, { waitUntil: "domcontentloaded" });
  return page.getByTestId("my-race-bet-ticket");
}

const cell = (part, boat, pos) => part.getByRole("button", { name: `${boat}号艇を${pos}着の候補に` });

test("マスで 1-23-234 を組むと3連単4点の式・合成オッズ・組ごとのオッズと人気・金額が出て、予算と配分（均等・均等払戻）を選べる", async ({ page }) => {
  const part = await open(page);
  await cell(part, 1, 1).click({ timeout: 30000 });
  // 0点の間は券種で比べるの表を出さない（ファン評価 P2）。1着だけでは3連単はまだ0点
  await expect(part.locator(".ta-bettype-cmp")).toHaveCount(0);
  for (const b of [2, 3]) await cell(part, b, 2).click();
  for (const b of [2, 3, 4]) await cell(part, b, 3).click();
  await expect(part.locator(".my-bet-ticket__line")).toContainText("3連単 1-23-234（4点）");
  await expect(part.locator(".my-bet-ticket__line")).toContainText("合成");
  const rows = part.locator(".ta-bar tbody tr");
  await expect(rows, "4組＋合計の行").toHaveCount(5);
  await expect(rows.first().locator("td").nth(2)).toHaveText(/^\d+番$/);
  await expect(part.locator(".ta-bettype-cmp tbody tr")).toHaveCount(5);
  // 予算と配分（オーナー 2026-12-16「myの買い目でも均等買いや均等払い戻しが選べるように」。12/13 の「置かない」を改めた）
  await expect(part.getByRole("spinbutton")).toHaveCount(1);
  const radios = part.getByRole("radiogroup", { name: "配分" });
  await expect(radios.getByRole("radio", { name: "均等払戻" })).toBeChecked();
  const stakes = async () => rows.evaluateAll((trs) => trs.slice(0, 4).map((tr) => tr.querySelectorAll("td")[3].textContent));
  const payout = await stakes();
  await radios.getByRole("radio", { name: "均等", exact: true }).check();
  expect(new Set(await stakes()).size, "均等は全ての組が同じ金額").toBe(1);
  expect(await stakes(), "均等払戻と均等で金額の並びが変わる").not.toEqual(payout);
  await expect(part.locator(".my-bet-ticket__disc")).toHaveText("公式のオッズを並べています。結果を保証するものではありません。");
  await expect(part).toContainText("ブラウザのタブを閉じるまで残る");
  await expect(page.locator("section.my-part").first().locator(".my-part__more")).toHaveAttribute("href", `/race/${THINKING_ASSIST_RACE}/assist`);
});

test("思考アシストで組んだ買い目が /my の部品にも出る（同じタブの sessionStorage）", async ({ page }) => {
  await routeThinkingAssistV16(page);
  await page.goto(`/race/${THINKING_ASSIST_RACE}/assist`);
  await page.getByRole("tablist", { name: "見方" }).getByRole("tab", { name: "買い目", exact: true }).click({ timeout: 20000 });
  await page.getByRole("button", { name: "マークシートを開く", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "マークシート" });
  await cell(sheet, 1, 1).click();
  await cell(sheet, 2, 2).click();
  await cell(sheet, 3, 3).click();
  const part = await open(page);
  await expect(part.locator(".my-bet-ticket__line")).toContainText("3連単 1-2-3（1点）", { timeout: 30000 });
  await expect(cell(part, 2, 2)).toHaveAttribute("aria-pressed", "true");
});
