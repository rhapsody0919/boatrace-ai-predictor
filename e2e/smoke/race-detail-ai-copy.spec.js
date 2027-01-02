// BOA-822 の公開（2026-11-27）で表示が無くなったので外した: レース荒れ度ムード演出（旧イン崩れ指数 VolatilityDisplay の波紋。2本）
// 旧 e2e/smoke.spec.js から切り出しスクリプトで移した（CI02。題・中身は元のまま、import の相対の字だけ1段深くした）
import { test, expect } from "../fixtures.js";
import { openFixedRaceBeforeStart } from "./helpers.js";

test.describe("AI用にコピー機能（BOA-194: race-ai-copy）", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  // 全文と質問の型は「変える」を開いた中にある（G1 作り直し 3/5。閉じた形が標準で、開閉は覚えない）。使う試験で開く
  const openSettings = (page) => page.locator(".ai-copy-banner__summary .ai-copy-banner__toggle").click();

  test("結果未確定レースでバナー・インラインのコピーボタンが表示される", async ({
    page,
  }) => {
    await openFixedRaceBeforeStart(page);

    await expect(page.locator(".data-race-table")).toBeVisible({
      timeout: 15000,
    });
    await expect(page.locator(".ai-copy-banner")).toBeVisible();
    await expect(page.locator(".ai-copy-btn-banner")).toBeVisible();
    await expect(page.locator(".ai-copy-btn-inline")).toBeVisible();
  });

  test("コピー後の案内は6秒を過ぎても残り、思考アシストへの行は置かない（カードの下の入口は残る）", async ({
    page,
  }) => {
    await openFixedRaceBeforeStart(page);
    const bannerButton = page.locator(".ai-copy-btn-banner");
    await expect(bannerButton).toBeVisible({ timeout: 15000 });
    await bannerButton.click();
    const box = page.locator(".ai-copy-next");
    await expect(box).toContainText("コピーしました");
    await page.waitForTimeout(7000);
    await expect(box).toBeVisible();
    await expect(box).not.toContainText("思考アシスト");
    const close = box.getByRole("button", { name: "閉じる" });
    await expect(close).toBeVisible();
    expect((await close.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await expect(page.getByText("材料を順に見るなら")).toBeVisible();
  });

  test("トーストの×で閉じ、マウスを重ねている間は消えない（BOA-832）", async ({
    page,
  }) => {
    await openFixedRaceBeforeStart(page);
    const bannerButton = page.locator(".ai-copy-btn-banner");
    await expect(bannerButton).toBeVisible({ timeout: 15000 });
    await bannerButton.click();
    const toast = page.getByRole("status");
    await expect(toast).toBeVisible();
    await toast.hover();
    await page.waitForTimeout(7000);
    await expect(toast).toBeVisible();
    await toast.getByRole("button", { name: "閉じる" }).click();
    await expect(page.locator(".ai-copy-next")).toHaveCount(0);
  });

  test("結果確定済みレースでは、未確定用の帯・ページ末尾のボタンは出ず、閉じた「AI用に結果つきでコピー」が出る", async ({ page }) => {
    // unifiedモデル運用開始日（2026-08-11〜）以降の結果確定済み日付
    await page.goto("/races/2026-08-11");
    await page.locator(".venue-grid-card--open").first().click();
    await page.locator(".race-card .predict-btn").first().click();
    await expect(page.locator(".race-result")).toBeVisible({
      timeout: 20000,
    });
    await expect(page.locator(".ai-copy-banner")).toHaveCount(0);
    await expect(page.locator(".ai-copy-btn-inline")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "AI用に結果つきでコピー" })).toBeVisible();
  });

  test("コピー実行後にトーストが表示され、クリップボードに整形済みMarkdownが入る", async ({
    page,
  }) => {
    await openFixedRaceBeforeStart(page);

    const bannerButton = page.locator(".ai-copy-btn-banner");
    await expect(bannerButton).toBeVisible({ timeout: 15000 });
    const scrollBefore = await page.evaluate(() => window.scrollY);
    await bannerButton.click();

    const toast = page.getByRole("status");
    await expect(toast).toBeVisible();
    // 思考アシストへの1行が続く（BOA-832）ので、文言の始まりで見る
    await expect(toast).toContainText("コピーしました");
    // コピーしても読んでいた位置から動かない（以前はデータ出走表へスクロールしていた。BOA-770）
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);

    const clipboardText = await page.evaluate(() =>
      navigator.clipboard.readText(),
    );
    // 見出し → レースの前提 → 表 → 注記 → 質問文 → 出典（BOA-770）。
    // 値の未解決を示す undefined/NaN が混入していないことを確認する
    expect(clipboardText).toMatch(
      /^## .+\n\n- 日付: \d{4}-\d{2}-\d{2}\n- 締切予定: /,
    );
    expect(clipboardText).toContain("- コピーした時刻: ");
    expect(clipboardText).toContain("| 項目 |");
    expect(clipboardText).toContain("項目の注記:");
    expect(clipboardText).toMatch(
      /\n出典: 龍神レーダー https:\/\/www\.boat-ai\.jp\/race\/\d{4}-\d{2}-\d{2}-\d{2}-\d{2}$/,
    );
    expect(clipboardText).not.toContain("undefined");
    expect(clipboardText).not.toContain("NaN");
    expect(clipboardText).not.toContain("競艇");
  });

  test("375px でもコピー後のトーストが下部ナビに隠れない", async ({ page }) => {
    // 以前はトーストの z-index（70）が RaceBottomNav（1500）より低く、スマホでは
    // 「コピーしました」が見えなかった（BOA-770 ファン評価）
    await page.setViewportSize({ width: 375, height: 800 });
    await openFixedRaceBeforeStart(page);
    const bannerButton = page.locator(".ai-copy-btn-banner");
    await expect(bannerButton).toBeVisible({ timeout: 15000 });
    await bannerButton.click();
    const toast = page.getByRole("status");
    // 思考アシストへの1行が続く（BOA-832）ので、文言の始まりで見る
    await expect(toast).toContainText("コピーしました");
    const onTop = await toast.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(
        r.left + r.width / 2,
        r.top + r.height / 2,
      );
      return el.contains(hit);
    });
    expect(onTop).toBe(true);
  });

  test("375px のプレビューで、表以外（前提の行・質問文・出典）は折り返して読める", async ({
    page,
  }) => {
    // 以前は全文を1つの <pre>（折り返しなし）で出しており、375px で質問文と
    // 出典が箱の右に切れていた（BOA-770 ファン評価2周目）
    await page.setViewportSize({ width: 375, height: 800 });
    await openFixedRaceBeforeStart(page);
    await expect(page.locator(".ai-copy-btn-banner")).toBeVisible({
      timeout: 15000,
    });
    await openSettings(page);
    await page.getByRole("button", { name: "コピーされる全文を見る" }).click();
    const preview = page.getByTestId("ai-copy-preview");
    await expect(preview).toContainText("出典: 龍神レーダー");
    const overflowing = await preview.evaluate((el) =>
      [...el.querySelectorAll("pre")]
        .filter((pre) => !pre.textContent.startsWith("|"))
        .filter((pre) => pre.scrollWidth > pre.clientWidth + 1)
        .map((pre) => pre.textContent.slice(0, 30)),
    );
    expect(overflowing).toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(375);
  });
});
