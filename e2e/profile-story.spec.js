import { test, expect } from "./fixtures.js";

/**
 * /profile を「作った理由の話」として読める形にする固定（オーナー 2026-12-23）。
 * - 見出し6つ（話の4つ・データの出どころ・ご意見）とカードの3行
 * - ご意見ボックスは URL が無いので、開くボタンからパネルが開く
 * - 外した物: 「50万円の大負け」の見出し・「的中率15%」・「月額3万円」・高額予想サイトへの怒り
 * - 構造化データ: Person は法人の Organization と同じ X の URL を sameAs に持たない。ProfilePage の dateModified は本文の最終更新と同じ日
 */

const HEADINGS = [
  "若松の唐揚げは、うまかった",
  "本業はエンジニア。なら作ろう",
  "要望には、なるべく応えます",
  "レース場に行きたくなるまで",
  "データの出どころ",
  "ご意見・ご要望",
];

test.describe("運営者と開発者のページ", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/profile", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".profile-name")).toBeVisible();
  });

  test("見出しとカードの3行が出て、外した語は出ない", async ({ page }) => {
    await expect(page.locator(".profile-container h1")).toHaveText(
      "龍神レーダーの運営者と開発者",
    );
    await expect(page).toHaveTitle("龍神レーダーの運営者・開発者｜作った理由");
    await expect(page.locator(".profile-section h2")).toHaveText(HEADINGS);
    const card = page.locator(".profile-card");
    await expect(card.locator(".profile-name")).toHaveText("らぷそでぃ");
    await expect(card.locator(".profile-title")).toHaveText(
      "龍神レーダー 開発者 ／ インフラエンジニア",
    );
    await expect(card.locator(".profile-operator")).toHaveText(
      "運営: 株式会社アーティス",
    );
    const body = page.locator(".profile-container");
    for (const gone of [
      "50万円の大負け",
      "的中率15%",
      "月額3万円",
      "高額予想サイト",
    ]) {
      await expect(body).not.toContainText(gone);
    }
  });

  test("要望の節に、声を受けて直した例が出る", async ({ page }) => {
    await expect(
      page.locator(".profile-section p", {
        hasText:
          "レースのページの「想定進入」が展示のコースを反映するように直しました",
      }),
    ).toHaveText(
      "実際に、展示で進入が変わったレースについての声をきっかけに調べ直し、レースのページの「想定進入」が展示のコースを反映するように直しました。届いた声は、作っている私も読んでいます。",
    );
  });

  test("データの出どころに展示とオッズがあり、「など」で他の出どころを閉じない", async ({
    page,
  }) => {
    await expect(
      page.locator(".profile-section p", { hasText: "をもとに、当サイトが" }),
    ).toHaveText(
      "ボートレース公式サイトで公表の出走表・直前情報（展示）・オッズ・結果などをもとに、当サイトが集計しています。",
    );
  });

  test("実績のリンクの札は、行き先のページの呼び名と同じ", async ({ page }) => {
    await expect(page.locator('.profile-links a[href="/accuracy"]')).toHaveText(
      "イン崩れ注意度の実績",
    );
  });

  test("ご意見ボックスを開くボタンでパネルが開く", async ({ page }) => {
    await page.getByRole("button", { name: "ご意見ボックスを開く" }).click();
    await expect(page.locator(".site-fb-panel")).toBeVisible();
  });

  test("Person に sameAs が無く、dateModified は本文の最終更新と同じ日", async ({
    page,
  }) => {
    const [profile] = await page
      .locator('script[type="application/ld+json"]')
      .evaluateAll((ss) =>
        ss
          .map((s) => JSON.parse(s.textContent))
          .filter((x) => x["@type"] === "ProfilePage"),
      );
    expect(profile.mainEntity).not.toHaveProperty("sameAs");
    const [y, m, d] = profile.dateModified.split("-").map(Number);
    await expect(page.locator(".profile-updated")).toHaveText(
      `最終更新: ${y}年${m}月${d}日`,
    );
  });
});
