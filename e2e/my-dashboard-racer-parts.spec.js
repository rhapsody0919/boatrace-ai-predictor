// /my の選手の部品6つ（順位・今節・期別の推移・直近10走・調子・近況ニュース）の登録。
// 題は訳のキーでなく日本語で出る・誰の部品か（名前か登録番号）が頭に出る・☆の選手から足せる・取得の失敗はその部品だけに出る
import { test, expect } from "./fixtures.js";

const KEY = "boatai-user:layout:my";
const FAV = "boatai-user:favorites:v1";
const CARDS = ["racer.rank", "racer.meetStanding", "racer.periodTrend", "racer.recentRuns", "racer.form", "racer.news"];
const TITLES = ["全国順位", "今節の得点率の位置", "期別成績の推移", "直近10走", "この選手の勝率の変化", "近況ニュース"];

async function seed(page, items, favorites = { racers: [4320], venues: [] }) {
  await page.addInitScript(({ KEY, FAV, items, favorites }) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem(KEY, JSON.stringify({ version: 1, scene: "my", items }));
    localStorage.setItem(FAV, JSON.stringify(favorites));
  }, { KEY, FAV, items, favorites });
}

test("6つの題が日本語で出て、どれも誰の部品かが頭に出る", async ({ page }) => {
  test.setTimeout(120000); // 6部品が選手の取得を一斉に読むので、冷えた最初の読みは1分近くかかる
  await seed(page, CARDS.map((card) => ({ card, params: { racerId: 4320 } })));
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".my-part__title h2")).toHaveText(TITLES, { timeout: 90000 });
  await expect(page.locator(".my-part__title h2", { hasText: "myBoard" })).toHaveCount(0);
  await expect(page.locator(".my-racer-part__who")).toHaveCount(6);
  await expect(page.locator(".my-racer-part__who").first()).toHaveText(/（4320）$|^登録番号 4320$/, { timeout: 30000 });
});

test("「詳しく →」は選手ページの同じ節へ飛ぶ", async ({ page }) => {
  await seed(page, [{ card: "racer.news", params: { racerId: 4320 } }, { card: "racer.recentRuns", params: { racerId: 4320 } }]);
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".my-part__more")).toHaveCount(2, { timeout: 30000 });
  await expect(page.locator(".my-part__more").nth(0)).toHaveAttribute("href", "/racer/4320#racer-news");
  await expect(page.locator(".my-part__more").nth(1)).toHaveAttribute("href", "/racer/4320#racer-race-list");
});

test("☆の選手から近況ニュースを足せる", async ({ page }) => {
  await seed(page, [{ card: "my.formRanking" }]);
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await page.locator(".my-dashboard__add").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /近況ニュース/ }).click();
  await dialog.getByRole("button", { name: /4320/ }).click();
  await dialog.getByRole("button", { name: "決定" }).click(); // 足すも下書き→決定（2026-12-22）
  await expect(page.locator(".my-part__title h2").last()).toHaveText("近況ニュース");
});

test("期別の成績の取得に失敗したら、その部品だけ失敗を出し、ほかは止めない", async ({ page }) => {
  await page.route("**/rest/v1/racer_period_stats*", (route) => route.fulfill({ status: 500, body: "{}" }));
  await seed(page, [{ card: "racer.periodTrend", params: { racerId: 4320 } }, { card: "racer.form", params: { racerId: 4320 } }]);
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".my-part").first().locator(".inline-fetch-error")).toBeVisible({ timeout: 30000 });
  await expect(page.locator(".my-part").nth(1).locator(".inline-fetch-error")).toHaveCount(0);
});

// ---- 値の出る状態（本番へ繋がず、見本の値を page.route で返す。見本と分かるよう racer_id 9000 番台・題に【見本】）----
const json = (route, body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

// 全選手の期別成績（順位の材料）。4320 を含む40人、勝率・2連対率・平均ST を人ごとにずらした見本
const sampleRankRows = () =>
  Array.from({ length: 40 }, (_, i) => ({
    racer_id: i === 0 ? 4320 : 9000 + i, win_rate: 7.5 - i * 0.1, top2_rate: 60 - i, first_count: 30 - i / 2, second_count: 20,
    starts: 80, avg_st: 0.14 + i * 0.002, grade: "A1", c1_entries: 20, c1_p1: 14 - i / 4,
  }));

async function routeSamples(page, { runs = false } = {}) {
  await page.route("**/rest/v1/racer_period_stats*", (route) =>
    // 順位は期で全選手を読む（racer_id の絞りが無い）。選手1人の期別（推移）は録画のまま
    route.request().url().includes("racer_id=eq.") ? route.fallback() : json(route, sampleRankRows()));
  await page.route("**/rest/v1/racer_news*", (route) => json(route, [{
    id: 900001, title: "【見本】この記事は試験用の見本です", summary: "出典つきの要約の見本。本文は写さない。",
    source_url: "https://example.com/sample", source_name: "見本の出典", published_at: "2026-12-01T00:00:00+00:00", created_at: "2026-12-01T00:00:00+00:00",
  }]));
  if (!runs) return;
  await page.route("**/rest/v1/race_entries*", (route) => {
    const date = /race_id=like\.(\d{4}-\d{2}-\d{2})-/.exec(decodeURIComponent(route.request().url()))?.[1];
    return date ? json(route, [{ race_id: `${date}-12-05`, boat_number: 3 }]) : route.fallback();
  });
  for (const table of ["races", "race_results", "race_conditions"]) {
    await page.route(`**/rest/v1/${table}*`, (route) =>
      /race_id=in\./.test(decodeURIComponent(route.request().url())) ? json(route, []) : route.fallback());
  }
}

test("値の出る状態: 順位に値と順位が出て、ニュースに出典つきの要約が出る", async ({ page }) => {
  await routeSamples(page);
  await seed(page, [{ card: "racer.rank", params: { racerId: 4320 } }, { card: "racer.news", params: { racerId: 4320 } }]);
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  const rank = page.locator(".my-part").first();
  await expect(rank.locator(".racer-rank-row").first()).toBeVisible({ timeout: 30000 });
  await expect(rank.locator(".racer-rank-line").first()).toContainText("1位");
  await expect(rank.locator(".inline-fetch-error")).toHaveCount(0);
  await expect(rank.locator(".racer-rank > h2")).toBeHidden(); // 題は部品の枠。中の見出しは二重にしない
  const news = page.locator(".my-part").nth(1);
  await expect(news.locator(".racer-news-item h3")).toHaveText("【見本】この記事は試験用の見本です", { timeout: 30000 });
  await expect(news.locator(".racer-news-source")).toHaveAttribute("href", "https://example.com/sample");
});

test("今日走る選手の今節は「走らない」の文を出さず、元の部品に渡す", async ({ page }) => {
  // 今節の得点表は偽の応答を作らない。元の部品が返す結果は再生の方式で変わる（録画だけ＝取得失敗の枠、素通し＝節が見つからず「まだ出せません」）。
  // どちらも「走る日だと判って元の部品へ渡した」結果なので、渡したこと（今日の出走の取得が走り、「走らない」の文が無い）と、
  // 元の部品の枠か「まだ出せません」の文のどちらかが出ることを確かめる
  await routeSamples(page, { runs: true });
  const asked = page.waitForRequest((req) => /race_entries/.test(req.url()) && decodeURIComponent(req.url()).includes("race_id=like."));
  await seed(page, [{ card: "racer.meetStanding", params: { racerId: 4320 } }]);
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await asked;
  // 「まだ出せません」の文は隠れたまま常に DOM にあり、元の部品が読み込み中の空の枠の時は2つ当たって即座に落ちる。見えている物で照らす
  await expect(page.locator(".my-part .racer-meet-standing").or(page.getByText("今節の順位はまだ出せません")).filter({ visible: true })).toBeVisible({ timeout: 30000 });
  await expect(page.getByText("今日は出走がありません")).toHaveCount(0);
});
