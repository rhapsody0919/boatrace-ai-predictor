// 「AI用にコピー」の帯は目的のカード4つで、押すとすぐその相談の文をコピーする（オーナー承認 2026-12-13「目的のカードで1タップ」）。
// 龍神の集計は切替1つ、質問の例・まとめて・全文は「ほかのコピー」の中（開閉は覚えない）。断りと20歳以上の1行は常に出す。
// 買い目の相談は、カードを押すとすぐ今の条件でコピーし、「買い目の条件を変える」で券種・形・点数・狙い・予算・配分を選んで、
// すぐ下の「この条件でコピー」で押せる。予算（既定2,000円）と配分（既定は均等払戻）、押した時刻のオッズを文に入れる。選んだ値は覚える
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
    await expect(scopeSwitch(page)).toBeChecked();
    await expect(banner).toContainText("結果を保証するものではありません");
    await expect(banner).toContainText("日本国内に住む20歳以上");
    // 短い断りは 1200〜1439px の詰めた帯だけ（ここは全文が出る）
    await expect(page.locator(".ai-copy-banner__band-note")).toBeHidden();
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
    // 上の龍神ヒントは、読み終わると高さが変わる。読み込み中に位置を控えると、コピーと無関係に scrollY が動く
    await expect(page.locator(".race-hint--loading")).toHaveCount(0, { timeout: 30000 });
    await card(page, "展開の相談").scrollIntoViewIfNeeded();
    const scrollBefore = await page.evaluate(() => window.scrollY);
    await card(page, "展開の相談").click();
    const text = await readClipboard(page);
    expect(text).toContain("1マークでどんな展開になりそうか");
    expect(text).not.toContain("軸を自分で決めるための材料");
    expect(text).toContain("結果を保証するものではありません");
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
    // 名前は残し（どれを押したか分かる）、「コピー」の札が「コピー済み」に変わる
    const done = page.locator(".ai-copy-card[data-done='true']");
    await expect(done.locator(".ai-copy-card__title")).toHaveText("✓ 展開の相談");
    await expect(done.locator(".ai-copy-card__pill")).toHaveText("コピー済み");
    await expect(page.locator(".ai-copy-btn-banner")).toContainText("1マークの展開と注目艇");
    await expect(page.locator(".ai-copy-inline")).toContainText("質問「展開の相談」付きでコピーします");
    // 「コピー済み」は少しの間だけで、元の名前に戻る
    await expect(page.locator(".ai-copy-card[data-done='true']")).toHaveCount(0, { timeout: 8000 });
    await expect(card(page, "展開の相談")).toContainText("展開の相談");
  });

  test("龍神の集計の切替を外すと、集計の節が無く、書き出しも出走表データだけと言い、覚えている", async ({ page }) => {
    await openRace(page);
    await scopeSwitch(page).click();
    await expect(scopeSwitch(page)).not.toBeChecked();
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
      [...banner.querySelectorAll("button, input, label")].map((b) => ({
        name: (b.textContent || b.getAttribute("aria-label") || "").trim().slice(0, 12),
        // チェックの印（20px）は、44px の行の label 全体で押せる
        h: (b.type === "checkbox" ? b.closest("label") : b).getBoundingClientRect().height,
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

  for (const width of [1200, 1280]) test(`${width}px: 短い断りを出したまま、タブを押し下げない（最初の画面 720px に入る）`, async ({ page }) => {
    await openRace(page, { viewport: { width, height: 720 } });
    await page.evaluate(() => scrollTo(0, 0));
    // 断りの全文は見た目だけ消すので、短い断りが見えていること（予測を出す UI の断りの欠けは P0）
    await expect(page.locator(".ai-copy-banner__band-note")).toBeVisible();
    await expect(page.locator(".ai-copy-banner__band-note")).toContainText("保証しません");
    // 短い断りは開閉と同じ行（行を増やさない）
    const note = await page.locator(".ai-copy-banner__band-note").boundingBox();
    const link = await page.locator(".ai-copy-banner__link").boundingBox();
    expect(Math.abs(note.y + note.height / 2 - (link.y + link.height / 2))).toBeLessThanOrEqual(4);
    const tabsTop = await page.locator("[role='tablist']").first().evaluate((el) => el.getBoundingClientRect().top);
    expect(tabsTop).toBeLessThan(620); // race-detail-pc-band-1280 と同じ線（高さ 720 − 100）
    // カードの名前と「コピー」の札がカードからはみ出さない
    const over = await page.locator(".ai-copy-card").evaluateAll((els) => els.map((el) => el.scrollWidth - el.clientWidth));
    expect(over).toEqual([0, 0, 0, 0]);
  });

  test("1200〜1439px はカード4つを1行に並べ、展示の札・集計の切替・開閉と詰める（タブを押し下げない）", async ({ page }) => {
    await openRace(page, { viewport: { width: 1280, height: 720 } });
    const ys = await page.locator(".ai-copy-card").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
    expect(new Set(ys).size).toBe(1);
    // 説明の2行目は見た目だけ消す（読み上げには残る）
    await expect(card(page, "軸の相談")).toContainText("1着候補の材料と、逃す材料を並べる");
    expect((await page.locator(".ai-copy-card__desc").first().boundingBox()).height).toBeLessThanOrEqual(2);
    // 押すとコピーすると分かるよう、「コピー」の札は残す
    await expect(card(page, "軸の相談").locator(".ai-copy-card__pill")).toBeVisible();
    const box = await page.locator(".ai-copy-banner").boundingBox();
    expect(box.height).toBeLessThanOrEqual(180); // 目安（根拠なし。実測は約165px）
  });
});

const group = (page, name) => page.getByRole("radiogroup", { name });
const LIVE = {
  ok: true,
  page: "3t",
  fetchedAt: "2026-09-18T04:40:00.000Z", // 13:40（日本時間）
  officialUpdatedAt: null,
  final: false,
  data: { trifectaAll: { "1-2-3": 12.3, "5-1-2": 8.4, "6-5-4": 0 } },
};

async function openRaceWithOdds(page, { live = LIVE } = {}) {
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
  const pages = await openRaceWithOdds(page, opts);
  await expect(group(page, "券種")).toHaveCount(0); // 開くまでは選びを出さない
  await openConditions(page);
  return pages;
}

async function copied(page) {
  await page.locator(".ai-copy-banner__bets-copy").click();
  return readClipboard(page);
}

test.describe("AI用にコピー: 買い目の相談（カードと条件）", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });
  test.setTimeout(150000);

  test("買い目の相談のカードを押すと、既定の 3連単・8点以内の買い目と見送り・断りが入る", async ({ page }) => {
    await openRaceWithOdds(page);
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
