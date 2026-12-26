import { test, expect } from "./fixtures.js";

/**
 * 選手ページの検索向けの中身（GS00、2026-10-28、seo-marketer の指摘）の固定。
 *
 * - 登録番号とよみを画面に出す（「選手名 登録番号」・よみでの検索、同姓同名の見分け）
 * - description に登録番号・支部・級を入れ、選手ごとに違う文にする
 * - 成績の見出しに選手名を入れる
 * - 取得に失敗した画面にも登録番号を入れ、全選手が同じ中身にならないようにする
 *   （URL 検査 10/25 で、同じ中身の画面の76件が /racer/4760 の重複にされた）
 * - 取得の失敗は1回だけ取り直す
 *
 * 3941 池田浩二（A1・愛知支部、よみ イケダ コウジ）。級は 12/31 まで変わらない（1/1・7/1 に切り替わる）
 */

const descriptionOf = (page) =>
  page.evaluate(
    () =>
      document
        .querySelector('meta[name="description"]')
        ?.getAttribute("content") ?? "",
  );

test("登録番号・よみ・選手名入りの見出しと、選手ごとの description を出す", async ({
  page,
}) => {
  await page.goto("/racer/3941");
  await expect(page.locator(".racer-profile-header h1")).toHaveText("池田浩二");
  await expect(page.locator(".racer-profile-header-kana")).toHaveText(
    "イケダ コウジ",
  );
  await expect(
    page.locator(".racer-profile-fact").filter({ hasText: "登録番号" }),
  ).toContainText("3941");
  await expect
    .poll(() => descriptionOf(page))
    .toContain("池田浩二選手（登録番号3941・愛知支部・A1）");
  await expect(page.locator(".racer-performance-stats h2").first()).toHaveText(
    "池田浩二の成績・調子",
  );

  const jsonLd = await page
    .locator('script[type="application/ld+json"]')
    .evaluateAll((nodes) =>
      nodes
        .map((n) => JSON.parse(n.textContent))
        .find((d) => d["@type"] === "ProfilePage"),
    );
  // Person は ProfilePage の mainEntity に入れる（dateModified は ProfilePage の項目、BOA-1688）
  expect(jsonLd.mainEntity).toMatchObject({
    "@type": "Person",
    name: "池田浩二",
    identifier: "3941",
    alternateName: "イケダ コウジ",
  });
});

test("取得に失敗した画面にも登録番号を入れる", async ({ page }) => {
  await page.route("**/rest/v1/racer_profiles*", (route) => route.abort());
  await page.goto("/racer/3941");
  await expect(page.locator(".racer-profile-error")).toContainText(
    "登録番号3941",
  );
  await expect(page).toHaveTitle("選手 登録番号3941 | 龍神レーダー");
  // 内部のエラー文は出さず、再読み込みと選手一覧への道を出す（ファン評価 GS00 2周目）
  const errorBox = page.locator(".racer-profile-error");
  await expect(errorBox).not.toContainText("Failed");
  await expect(errorBox.locator("button")).toBeVisible();
  await expect(errorBox.locator("a[href='/racers']")).toBeVisible();
});

test("取得の失敗は1回だけ取り直し、2回目が通れば選手のページを出す", async ({
  page,
}) => {
  let failed = false;
  await page.route("**/rest/v1/racer_profiles*", (route) => {
    if (failed) return route.fallback();
    failed = true;
    return route.abort();
  });
  await page.goto("/racer/3941");
  await expect(page.locator(".racer-profile-header h1")).toHaveText("池田浩二");
  await expect(page.locator(".racer-profile-error")).toHaveCount(0);
});

test("プロフィールが無い選手の見出しにも登録番号を入れる（全員が同じ見出しにならない）", async ({
  page,
}) => {
  // 3081 はプロフィール未取得の選手（smoke の「プロフィール未取得の選手ページ」と同じ）
  await page.goto("/racer/3081");
  await expect(page.locator(".racer-profile-header h1")).toHaveText(
    "登録番号3081の選手情報なし",
  );
  // 次に進む先（選手一覧）を案内する
  await expect(
    page.locator(".racer-profile-card-empty a[href='/racers']"),
  ).toBeVisible();
});

test("数字でない番号は DB に問い合わせず「該当なし」の画面にする（内部のエラー文を出さない）", async ({
  page,
}) => {
  await page.goto("/racer/abc");
  await expect(page.locator(".racer-profile-card-empty")).toBeVisible();
  await expect(page.locator(".racer-profile-error")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("invalid input");
});

test("会場別・枠番別の表の1着の割合は「1着率」と書く（「勝率」は公式の点の勝率と紛れる）", async ({
  page,
}) => {
  await page.goto("/racer/3941");
  const headers = page.locator(".racer-performance-stats th");
  await expect(headers.filter({ hasText: "1着率" }).first()).toBeVisible();
  await expect(headers.filter({ hasText: /^勝率$/ })).toHaveCount(0);
});

test("F率には走数を添え、「?」で期間と、公式の期別成績の F の回数と別の集計だと分かるようにする", async ({
  page,
}) => {
  // 3941 は 2025年12月以降に F がある（ファン評価 GS00 3周目で「F率 0.4%」と公式の F0回が食い違って見えた）
  // 期間・集計の違いは本文から「?」へ移した（plan.md §14 P-20、H5 オーナー承認 12/7）。走数と本数は本文に残す（上の要約の F と食い違って見えないように）
  await page.goto("/racer/3941");
  const fRate = page.locator(".racer-stat-sub", { hasText: "F率" });
  await expect(fRate).toContainText(/（\d+走中\d+本）/);
  await fRate.locator("button").click();
  const note = page.getByRole("note");
  await expect(note).toContainText("2025/12/3以降");
  await expect(note).toContainText("公式の期別成績の F の回数とは別の集計");
});


test("選手のパンくずを画面と同じ3項目で出し、取得失敗時には構造化データを出さない", async ({
  page,
}) => {
  const scripts = page.locator('script[type="application/ld+json"]');
  const ofType = (type) =>
    scripts.evaluateAll(
      (nodes, type) =>
        nodes
          .map((node) => JSON.parse(node.textContent))
          .filter((data) => data["@type"] === type),
      type,
    );
  await page.goto("/racer/3941");
  await expect(page.locator(".racer-profile-header h1")).toHaveText("池田浩二");
  await expect.poll(() => ofType("BreadcrumbList")).toEqual([
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "ホーム",
          item: "https://www.boat-ai.jp/",
        },
        {
          "@type": "ListItem",
          position: 2,
          name: "選手一覧",
          item: "https://www.boat-ai.jp/racers",
        },
        {
          "@type": "ListItem",
          position: 3,
          name: "池田浩二",
          item: "https://www.boat-ai.jp/racer/3941",
        },
      ],
    },
  ]);
  const pages = await ofType("ProfilePage");
  expect(pages).toHaveLength(1);
  expect(pages[0].mainEntity).toMatchObject({
    "@type": "Person",
    name: "池田浩二",
    identifier: "3941",
  });
  // dateModified は期別の最新の calc_to（ISO の日付）。期別が届いた後に入る
  await expect
    .poll(async () => (await ofType("ProfilePage"))[0]?.dateModified ?? "")
    .toMatch(/^\d{4}-\d{2}-\d{2}$/);

  await page.route("**/rest/v1/racer_profiles*", (route) => route.abort());
  await page.reload();
  await expect(page.locator(".racer-profile-error")).toBeVisible();
  expect(await ofType("BreadcrumbList")).toEqual([]);
  expect(await ofType("ProfilePage")).toEqual([]);
});
