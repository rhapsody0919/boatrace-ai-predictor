// 「AI用にコピー」の買い目の相談: カードを押すとすぐ今の条件でコピーし、「買い目の条件を変える」で券種・形・点数・狙い・予算・配分を選んで、
// すぐ下の「この条件でコピー」で押せる（オーナー承認 2026-12-13「目的のカードで1タップ」）。予算（既定2,000円）と配分（既定は均等払戻）、
// 押した時刻のオッズを文に入れる（オーナー 2026-12-13）。選んだ値は覚える
import { test, expect } from "../fixtures.js";
import { openFixedRaceBeforeStart } from "./helpers.js";
import { routeAnalogyV16 } from "../analogy-v16-fixture.js";

const group = (page, name) => page.getByRole("radiogroup", { name });
const card = (page, name) => page.locator(".ai-copy-card", { hasText: name });
const LIVE = {
  ok: true,
  page: "3t",
  fetchedAt: "2026-09-18T04:40:00.000Z", // 13:40（日本時間）
  officialUpdatedAt: null,
  final: false,
  data: { trifectaAll: { "1-2-3": 12.3, "5-1-2": 8.4, "6-5-4": 0 } },
};

async function openRace(page, { live = LIVE } = {}) {
  const pages = [];
  await page.route("**/api/odds/live**", (route) => {
    pages.push(new URL(route.request().url()).searchParams.get("page"));
    return live ? route.fulfill({ json: live }) : route.fulfill({ status: 500, json: { ok: false } });
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await routeAnalogyV16(page, { preview: false });
  await openFixedRaceBeforeStart(page);
  await expect(page.locator(".ai-copy-btn-banner")).toBeVisible({ timeout: 15000 });
  return pages;
}

const openConditions = (page) => page.getByRole("button", { name: "買い目の条件を変える" }).click();

async function openBets(page, opts) {
  const pages = await openRace(page, opts);
  await expect(group(page, "券種")).toHaveCount(0); // 開くまでは選びを出さない
  await openConditions(page);
  return pages;
}

async function readClipboard(page) {
  await expect(page.getByRole("status")).toContainText("コピーしました");
  return page.evaluate(() => navigator.clipboard.readText());
}

async function copied(page) {
  await page.locator(".ai-copy-banner__bets-copy").click();
  return readClipboard(page);
}

test.describe("AI用にコピー: 買い目の相談", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });
  test.setTimeout(150000);

  test("買い目の相談のカードを押すと、既定の 3連単・8点以内の買い目と見送り・断りが入る", async ({ page }) => {
    await openRace(page);
    await expect(card(page, "買い目の相談")).toContainText("3連単・おまかせ・8点以内・2,000円 均等払戻");
    await card(page, "買い目の相談").click();
    const text = await readClipboard(page);
    expect(text).toContain("3連単の買い目");
    expect(text).toContain("8点以内");
    expect(text).toContain("見送り");
    expect(text).toContain("外れる条件");
    expect(text).not.toContain("買い目を自分で決めるための材料");
    expect(text).toContain("結果を保証するものではありません");
    // 押したカードは「コピー済み」になり、ページ末尾のボタンも買い目の相談になる
    await expect(page.locator(".ai-copy-card[data-done='true']")).toContainText("コピー済み");
    await expect(page.locator(".ai-copy-inline")).toContainText("質問「買い目の相談」付きでコピーします");
  });

  test("「この条件でコピー」は条件のすぐ下にあり、上へ戻らずに押せる", async ({ page }) => {
    await openBets(page);
    const alloc = await group(page, "配分").boundingBox();
    const copy = await page.locator(".ai-copy-banner__bets-copy").boundingBox();
    expect(copy.y).toBeGreaterThan(alloc.y);
    // 配分の札と注記の下、約200px 以内（目安、根拠なし。前は上の主ボタンまで約800px 戻った）
    expect(copy.y - (alloc.y + alloc.height)).toBeLessThan(200);
    expect(copy.height).toBeGreaterThanOrEqual(44);
    await expect(page.locator(".ai-copy-banner__bets-copy")).toContainText("3連単・おまかせ・8点以内・2,000円 均等払戻");
  });

  test("券種・形・点数・狙いを選ぶと、その値で買い目を求める文になり、開き直しても覚えている", async ({ page }) => {
    test.setTimeout(120000);
    await openBets(page);
    for (const name of ["券種", "形", "点数", "狙い"]) await expect(group(page, name)).toBeVisible();
    await expect(group(page, "券種").getByRole("radio", { name: "3連単" })).toHaveAttribute("aria-checked", "true");
    await group(page, "券種").getByRole("radio", { name: "2連複" }).click();
    await group(page, "形").getByRole("radio", { name: "フォーメーション" }).click();
    await group(page, "点数").getByRole("radio", { name: "12点" }).click();
    await group(page, "狙い").getByRole("radio", { name: "穴" }).click();
    const text = await copied(page);
    expect(text).toContain("2連複の買い目をフォーメーションで組んでください。点数は12点以内です。");
    expect(text).toContain("穴の組み立てにしてください");
    expect(text).toContain("結果を保証するものではありません");

    // カードの2行目にも今の条件が出る
    await expect(card(page, "買い目の相談")).toContainText("2連複・フォーメーション・12点以内");

    await page.reload();
    await expect(page.locator(".ai-copy-btn-banner")).toBeVisible({ timeout: 15000 });
    await openConditions(page);
    await expect(group(page, "券種").getByRole("radio", { name: "2連複" })).toHaveAttribute("aria-checked", "true");
    await expect(group(page, "狙い").getByRole("radio", { name: "穴" })).toHaveAttribute("aria-checked", "true");
  });

  test("単勝では形を選ばせず文にも入れない。3連単のボックスでは5点を選べない", async ({ page }) => {
    await openBets(page);
    await group(page, "形").getByRole("radio", { name: "ボックス" }).click();
    await expect(group(page, "点数").getByRole("radio", { name: "5点" })).toHaveCount(0);
    await group(page, "券種").getByRole("radio", { name: "単勝" }).click();
    await expect(group(page, "形")).toHaveCount(0);
    const text = await copied(page);
    expect(text).toContain("単勝の買い目を組んでください。");
    expect(text).not.toContain("ボックスで");
  });
  test("既定は2,000円・均等払戻で、選んだ券種のオッズを低い順・取得時刻つきで文に入れる（票0は省く）", async ({ page }) => {
    const pages = await openBets(page);
    await expect(group(page, "予算").getByRole("radio", { name: "2,000円" })).toHaveAttribute("aria-checked", "true");
    await expect(group(page, "配分").getByRole("radio", { name: "均等払戻" })).toHaveAttribute("aria-checked", "true");
    await expect(page.locator(".ai-copy-banner")).toContainText("払戻が賭けた合計を下回ることもあります");
    const text = await copied(page);
    expect(pages).toContain("3t");
    expect(text).toContain("## オッズ（3連単、13:40に取得。締切までに変わります。低い順）\n5-1-2 8.4 / 1-2-3 12.3");
    expect(text).not.toContain("6-5-4");
    expect(text).toContain("予算は2,000円です。");
    expect(text).toContain("（均等払戻）");
    expect(text).toContain("使ったオッズと、その組で決まったときの払戻の目安も並べてください");
    expect(text).toContain("予算と各点100円以上を優先し");
    expect(text).not.toContain("払い戻しをそろえるための金額の計算はしないでください");
    expect(text.indexOf("## オッズ")).toBeLessThan(text.indexOf("予算は2,000円"));
    expect(text).toContain("結果を保証するものではありません");
  });

  test("予算は札と自由入力（100円単位に切り下げ）で変えられ、均等・金額は出さないも選べ、開き直しても覚えている", async ({ page }) => {
    await openBets(page);
    await group(page, "予算").getByRole("radio", { name: "5,000円" }).click();
    await group(page, "配分").getByRole("radio", { name: "均等買い" }).click();
    await expect(page.locator(".ai-copy-banner")).toContainText("均等買いは、各点に同じ金額を割り振ります。");
    let text = await copied(page);
    expect(text).toContain("予算は5,000円です。");
    expect(text).toContain("（均等買い）");

    const input = page.getByRole("spinbutton", { name: "予算（円、100円単位）" });
    await input.fill("1234");
    await input.press("Enter");
    await expect(input).toHaveValue("1200");
    await expect(group(page, "予算").getByRole("radio", { checked: true })).toHaveCount(0);
    text = await copied(page);
    expect(text).toContain("予算は1,200円です。");
    // 幅の外は端に寄せる（50円 → 100円）
    await input.fill("50");
    await input.press("Enter");
    await expect(input).toHaveValue("100");
    await input.fill("1200");
    await input.press("Enter");

    await group(page, "配分").getByRole("radio", { name: "金額は出さない" }).click();
    text = await copied(page);
    expect(text).toContain("金額の配分は出さないでください。");
    expect(text).not.toContain("予算は");

    await page.reload();
    await expect(page.locator(".ai-copy-btn-banner")).toBeVisible({ timeout: 15000 });
    await openConditions(page);
    await expect(page.getByRole("spinbutton", { name: "予算（円、100円単位）" })).toHaveValue("1200");
    await expect(group(page, "配分").getByRole("radio", { name: "金額は出さない" })).toHaveAttribute("aria-checked", "true");
  });

  test("オッズが取れなくてもコピーは止めず、取れなかったと書く。軸の相談ではオッズを取らない", async ({ page }) => {
    const pages = await openBets(page, { live: null });
    const text = await copied(page);
    expect(text).toContain("## オッズ（3連単）\n取得できませんでした。この文にオッズはありません。");
    expect(text).toContain("オッズが無いときは金額を出さずにそう書いてください");

    const before = pages.length;
    await card(page, "軸の相談").click();
    const axis = await readClipboard(page);
    expect(axis).not.toContain("## オッズ");
    expect(pages.length).toBe(before);
  });

  test("3連複は公式どおり「=」でつなぎ、締切時のオッズ（final）は「締切時の公式のオッズ」と書く", async ({ page }) => {
    await openBets(page, {
      live: { ok: true, page: "3f", fetchedAt: "2026-09-18T05:20:00.000Z", final: true, data: { trioAll: { "1-2-5": 4.1 } } },
    });
    await group(page, "券種").getByRole("radio", { name: "3連複" }).click();
    const text = await copied(page);
    expect(text).toContain("## オッズ（3連複、締切時の公式のオッズ。14:20に取得。低い順）\n1=2=5 4.1");
  });
});
