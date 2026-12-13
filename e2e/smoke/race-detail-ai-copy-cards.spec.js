// 「AI用にコピー」の帯は目的のカード4つで、押すとすぐその相談の文をコピーする（オーナー承認 2026-12-13「目的のカードで1タップ」）。
// 龍神の集計は切替1つ、質問の例・まとめて・全文は「ほかのコピー」の中（開閉は覚えない）。断りと20歳以上の1行は常に出す
import { test, expect } from "../fixtures.js";
import { openFixedRaceBeforeStart } from "./helpers.js";
import { routeAnalogyV16 } from "../analogy-v16-fixture.js";

const OPEN_KEY = "boatai-user:ai-copy-open";
const CARDS = ["軸の相談", "買い目の相談", "展開の相談", "データだけ"];
const BANNER_HEIGHT_MAX = 560; // 目安（根拠なし。375px の閉じた形の実測は約540px、カード2段と切替・開閉・断り）

async function openRace(page, { viewport = { width: 375, height: 812 } } = {}) {
  await page.setViewportSize(viewport);
  await routeAnalogyV16(page, { preview: false });
  await openFixedRaceBeforeStart(page);
  await expect(page.locator(".ai-copy-btn-banner")).toBeVisible({ timeout: 15000 });
}
const card = (page, name) => page.locator(".ai-copy-card", { hasText: name });
const toggle = (page) => page.locator(".ai-copy-banner__summary .ai-copy-banner__toggle");
const scopeSwitch = (page) => page.getByRole("switch", { name: /龍神の集計も入れる/ });

async function readClipboard(page) {
  await expect(page.getByRole("status")).toContainText("コピーしました");
  return page.evaluate(() => navigator.clipboard.readText());
}

test.describe("AI用にコピー: 目的のカード", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });
  test.setTimeout(150000);

  test("閉じた形: 見出し・使い方・カード4つ・集計の切替・断りと20歳以上が出て、選びの札は出ない", async ({ page }) => {
    await openRace(page);
    const banner = page.locator(".ai-copy-banner");
    await expect(banner.getByRole("heading", { name: "AI に相談する文をコピー" })).toBeVisible();
    await expect(banner).toContainText("ChatGPT・Gemini などの AI に貼って、続けて質問できます");
    await expect(page.locator(".ai-copy-card")).toHaveCount(4);
    for (const name of CARDS) await expect(card(page, name)).toBeVisible();
    await expect(card(page, "軸の相談")).toContainText("1着候補の材料と、逃す材料を並べる");
    // 既定（軸の相談）のカードが帯の主のボタン
    await expect(page.locator(".ai-copy-btn-banner")).toHaveCount(1);
    await expect(page.locator(".ai-copy-btn-banner")).toContainText("軸の相談");
    await expect(scopeSwitch(page)).toHaveAttribute("aria-checked", "true");
    await expect(banner).toContainText("結果を保証するものではありません");
    await expect(banner).toContainText("日本国内に住む20歳以上");
    await expect(page.getByRole("radiogroup")).toHaveCount(0);
    await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
    const box = await banner.boundingBox();
    expect(box.height).toBeLessThanOrEqual(BANNER_HEIGHT_MAX);
    // 2×2 に並ぶ（1段目の2枚は同じ高さの位置）
    const [a, b, c] = await Promise.all(CARDS.slice(0, 3).map((n) => card(page, n).boundingBox()));
    expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(1);
    expect(c.y).toBeGreaterThan(a.y + a.height - 1);
  });

  // 展示の前後は、展示の2つの取得（展示タイム・展示ST）の応答を差し替えて作る（固定のレースがどちらかに依らない）
  for (const { name, published, badge, noteCount } of [
    { name: "展示前", published: false, badge: "展示前", noteCount: 1 },
    { name: "展示後", published: true, badge: "展示反映済み", noteCount: 0 },
  ]) {
    test(`${name}: 札は「${badge}」で、展示の注意は開いた中に${noteCount}件`, async ({ page }) => {
      const rows = (extra) => (published ? [{ boat_number: 1, ...extra }] : []);
      await page.route("**/rest/v1/rpc/get_race_exhibition_trend*", (route) =>
        route.fulfill({ json: rows({ exhibition_time: 6.78 }) }),
      );
      await page.route("**/rest/v1/rpc/get_race_st_predictability*", (route) =>
        route.fulfill({ json: rows({ exhibition_st: 0.12 }) }),
      );
      await openRace(page);
      await expect(page.locator(".ai-copy-banner__badge")).toHaveText(badge);
      await toggle(page).click();
      const note = page.getByText("展示の前なので展示の行は空です。展示が出た後にページを開き直してコピーすると入ります");
      await expect(note).toHaveCount(noteCount);
    });
  }

  test("カードを押すとすぐその相談の文がコピーされ、カードが「コピー済み」になり、ページ末尾のボタンも同じ相談になる", async ({ page }) => {
    await openRace(page);
    await card(page, "展開の相談").scrollIntoViewIfNeeded();
    const scrollBefore = await page.evaluate(() => window.scrollY);
    await card(page, "展開の相談").click();
    const text = await readClipboard(page);
    expect(text).toContain("1マークでどんな展開になりそうか");
    expect(text).not.toContain("軸を自分で決めるための材料");
    expect(text).toContain("結果を保証するものではありません");
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
    await expect(page.locator(".ai-copy-card[data-done='true']")).toHaveText(/コピー済み/);
    await expect(page.locator(".ai-copy-btn-banner")).toContainText("1マークの展開と注目艇");
    await expect(page.locator(".ai-copy-inline")).toContainText("質問「展開の相談」付きでコピーします");
    // 「コピー済み」は少しの間だけで、元の名前に戻る
    await expect(page.locator(".ai-copy-card[data-done='true']")).toHaveCount(0, { timeout: 8000 });
    await expect(card(page, "展開の相談")).toContainText("展開の相談");
  });

  test("龍神の集計の切替を外すと、集計の節が無く、書き出しも出走表データだけと言い、覚えている", async ({ page }) => {
    await openRace(page);
    await scopeSwitch(page).click();
    await expect(scopeSwitch(page)).toHaveAttribute("aria-checked", "false");
    await card(page, "軸の相談").click();
    const text = await readClipboard(page);
    expect(text).toContain("上記はボートレースの出走表データです。");
    expect(text).not.toContain("## 龍神レーダーの集計の値");
    expect(await page.evaluate(() => localStorage.getItem("boatai-user:ai-copy-scope"))).toBe("table");
  });

  test("「ほかのコピー」を開くと質問の例・まとめて・全文が出て、開閉は覚えない（開き直すと閉じた形）", async ({ page }) => {
    await openRace(page);
    await toggle(page).click();
    await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
    expect(await page.evaluate((k) => localStorage.getItem(k), OPEN_KEY)).toBeNull();
    // 開く中身と aria-controls で結ぶ（読み上げが「開く先」を辿れる）
    const controls = await toggle(page).getAttribute("aria-controls");
    expect(controls).toBeTruthy();
    await expect(page.locator(".ai-copy-banner__settings")).toHaveAttribute("id", controls);
    const banner = page.locator(".ai-copy-banner");
    await expect(banner).toContainText("この質問でコピー");
    await expect(page.getByRole("button", { name: "1号艇が1着を逃す材料は？" })).toBeVisible();
    await expect(page.getByRole("button", { name: "コピーされる全文を見る" })).toBeVisible();
    await page.reload();
    await expect(page.locator(".ai-copy-btn-banner")).toBeVisible({ timeout: 15000 });
    await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator(".ai-copy-banner__settings")).toHaveCount(0);
  });

  test("前に開閉を覚えた端末（ai-copy-open=open が残る）でも、閉じた形で出る", async ({ page }) => {
    await page.addInitScript((k) => localStorage.setItem(k, "open"), OPEN_KEY);
    await openRace(page);
    await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator(".ai-copy-banner__settings")).toHaveCount(0);
    const box = await page.locator(".ai-copy-banner").boundingBox();
    expect(box.height).toBeLessThanOrEqual(BANNER_HEIGHT_MAX);
  });

  test("「ほかのコピー」を開いただけでは、新しい取得（/rest/v1）が増えない（質問の例は押したときだけ文を組む）", async ({ page }) => {
    const calls = [];
    page.on("request", (req) => {
      if (req.url().includes("/rest/v1/")) calls.push(new URL(req.url()).pathname);
    });
    await openRace(page);
    await page.waitForTimeout(2000);
    const before = calls.length;
    await toggle(page).click();
    await expect(page.getByRole("button", { name: "1号艇が1着を逃す材料は？" })).toBeVisible();
    await page.waitForTimeout(2000);
    expect(calls.slice(before)).toEqual([]);
  });

  test("質問の例を押すと、その質問付きでコピーされる（型の依頼ではなく例の質問）", async ({ page }) => {
    await openRace(page);
    await toggle(page).click();
    await page.getByRole("button", { name: "1号艇が1着を逃す材料は？" }).click();
    const text = await readClipboard(page);
    expect(text).toContain("龍神レーダーの集計です。1号艇が1着を逃す材料は？");
    expect(text).not.toContain("軸を自分で決めるための材料");
    expect(text).toContain("結果を保証するものではありません");
  });

  test("プレビューでコピーされる全文（表と出典を含む）が見られる", async ({ page }) => {
    await openRace(page, { viewport: { width: 1280, height: 900 } });
    await toggle(page).click();
    await page.getByRole("button", { name: "コピーされる全文を見る" }).click();
    const preview = page.getByTestId("ai-copy-preview");
    await expect(preview).toContainText("| 項目 |");
    await expect(preview).toContainText("出典: 龍神レーダー");
    // 「データだけ」のカードを押すと、全文の質問文が差し替わる
    await card(page, "データだけ").click();
    await expect(preview).toContainText("このあと質問します。");
    // ページ末尾のボタンに、上で選んだ質問が添えられる（BOA-770 ファン評価）
    await expect(page.locator(".ai-copy-inline")).toContainText("質問「データだけ」付きでコピーします");
  });

  test("押せる物は高さ44px以上（開いた形）", async ({ page }) => {
    await openRace(page);
    await toggle(page).click();
    await page.getByRole("button", { name: "買い目の条件を変える" }).click();
    const heights = await page.locator(".ai-copy-banner").evaluate((banner) =>
      [...banner.querySelectorAll("button, input")].map((b) => ({
        name: (b.textContent || b.getAttribute("aria-label") || "").trim().slice(0, 12),
        h: b.getBoundingClientRect().height,
      })),
    );
    expect(heights.length).toBeGreaterThanOrEqual(30);
    expect(heights.filter((x) => x.h < 43.5)).toEqual([]);
  });

  test("ダークでは青い文字が primary-400、ライトでは primary-700", async ({ page }) => {
    await openRace(page);
    const color = () => toggle(page).evaluate((el) => getComputedStyle(el).color);
    await page.emulateMedia({ colorScheme: "dark" });
    await expect.poll(color).toBe("rgb(56, 189, 248)");
    await page.emulateMedia({ colorScheme: "light" });
    await expect.poll(color).toBe("rgb(3, 105, 161)");
  });

  test("1200〜1439px はカード4つを1行に並べ、展示の札・集計の切替・開閉と詰める（タブを押し下げない）", async ({ page }) => {
    await openRace(page, { viewport: { width: 1280, height: 720 } });
    const ys = await page.locator(".ai-copy-card").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
    expect(new Set(ys).size).toBe(1);
    // 説明の2行目は見た目だけ消す（読み上げには残る）
    await expect(card(page, "軸の相談")).toContainText("1着候補の材料と、逃す材料を並べる");
    expect((await page.locator(".ai-copy-card__desc").first().boundingBox()).height).toBeLessThanOrEqual(2);
    const box = await page.locator(".ai-copy-banner").boundingBox();
    expect(box.height).toBeLessThanOrEqual(180); // 目安（根拠なし。実測は約165px）
  });
});
