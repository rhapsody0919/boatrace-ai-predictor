import { test, expect } from "./fixtures.js";
import { settled } from "./settled.js";

// BOA-612: 広い画面で6艇の表の文字を大きくし、1行に1艇を並べるリスト・グラフは読みやすい幅（1200px）で止める。
// BOA-881（2026-10-16 オーナー承認）で、ページは 1600px から最大1200の列（画面の中央）に変えた。
// 6艇の表も列の幅（1200）に入る
test.describe("レース詳細の広い画面（BOA-612）", () => {
  test.slow();

  test("1920px: 6艇の表は列（1200px）いっぱい、リストとグラフは1200pxで止まり、表の文字がそろう", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1000 });
    // 児島 2026-09-29 12R（予選2日目。今節タブに得点率早見が出る）
    await page.goto("/race/2026-09-29-16-12");
    // 結果が確定したレースは「結果」タブが既定になる。9/29 の録画時刻ではまだ
    // 結果が無く「基本情報」が既定だったが、それ以降に撮った録画では結果が入って
    // いる（2026-10-01 の撮り直しがこれで不採用になった）。タブを明示して開く
    await page.locator(".race-tabs-btn", { hasText: "基本情報" }).click();
    await expect(page.locator(".drt-table").first()).toBeVisible({
      timeout: 30000,
    });
    const width = (sel) =>
      page
        .locator(sel)
        .first()
        .evaluate((el) => el.getBoundingClientRect().width);
    const fontSize = (sel) =>
      page
        .locator(sel)
        .first()
        .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));

    // ページは 出走6艇の面 248 ＋ 間 24 ＋ 本文 1200 ＋ 間 24 ＋ レースの今の面 320 = 1816
    // （pc-zero 2/5、2026-12-05 オーナー承認。1/5 の 1472 に 1800px 以上の右の面を足した。本文は 1200 のまま）
    expect(await width(".race-detail-page-v2")).toBe(1816);
    // 6艇の列を持つ表は、本文の列（1200）の中のカードの内側いっぱい（1920px で 1166px）
    expect(await width(".drt-table")).toBeGreaterThanOrEqual(1150);
    // 1行に1艇のバーは 1200px で止める（名前と数値が離れすぎない。ファン評価1周目）
    expect(await width(".rbit-bars")).toBeLessThanOrEqual(1200);
    // 行見出し・補足行も数値に合わせて大きくする（ファン評価1周目）
    // 数字の欄は PC の表の数字 18px（--font-size-pc-num、H5 オーナー承認 2026-12-07 に 17、12/9 に 18。旧は 15）
    expect(await fontSize(".drt-table td.drt-value, .drt-table .drt-cell")).toBe(18);
    expect(await fontSize(".drt-label-cell")).toBeGreaterThanOrEqual(14);
    expect(await fontSize(".drt-grade")).toBeGreaterThanOrEqual(13);

    // 枠番別傾向の数値もデータ出走表と同じく大きくする（3周目: span 側の指定で効いていなかった）。
    // 枠番別傾向は会場タブ（2026-12-15 に基本情報から移した）
    await page.locator('.race-tabs-btn[data-tab-id="venue"]').click();
    await expect(page.locator(".vtp-table .vtp-main").first()).toBeVisible({ timeout: 30000 });
    expect(await fontSize(".vtp-table .vtp-main")).toBeGreaterThanOrEqual(14);

    // 今節タブ: リストと推移グラフは 1200px で止める（点が横に潰れない）、得点率早見は 13px
    await page.locator(".race-tabs-btn", { hasText: "今節" }).click();
    await expect(page.locator(".race-meet-tab")).toBeVisible({ timeout: 30000 });
    expect(await width(".race-meet-tab")).toBeLessThanOrEqual(1200);
    await expect(page.locator(".rmt-forecast-table")).toBeVisible({
      timeout: 30000,
    });
    expect(await fontSize(".rmt-forecast-table")).toBeGreaterThanOrEqual(13);

    // 今節タブの小さい文字（10.4px）も一段上げる（2周目）
    expect(await fontSize(".rmt-compare th")).toBeGreaterThanOrEqual(12.5);

    // 枠別情報の1行1項目のリストも 1200px で止める（2周目で漏れを指摘）
    await page.locator(".race-tabs-btn", { hasText: "枠別情報" }).click();
    await expect(page.locator(".nsc-card")).toBeVisible({ timeout: 30000 });
    expect(await width(".nsc-card")).toBeLessThanOrEqual(1200);

    // オッズ一覧は表を広く使い、オッズの数字も大きくする（2周目）
    await page.locator('.race-tabs-btn[data-tab-id="oddsList"]').click();
    await expect(page.locator(".race-odds-list-tab").first()).toBeVisible({
      timeout: 30000,
    });
    // 読み込み中の箱から本体に差し替わる間は、握った要素が外れて文字の大きさが空（NaN）になる。
    // 毎回 document から引き直し、値が落ち着いてから測る（12.5px の下限は変えない）
    const smallest = await settled(() =>
      page.evaluate(() => {
        const root = document.querySelector(".race-odds-list-tab");
        if (!root) return null;
        const min = Math.min(
          ...[...root.querySelectorAll("*")]
            .filter((el) => el.children.length === 0 && el.textContent.trim())
            .map((el) => parseFloat(getComputedStyle(el).fontSize)),
        );
        return Number.isFinite(min) ? min : null;
      }),
    );
    expect(smallest, "オッズ一覧の文字の大きさが測れる").not.toBeNull();
    expect(smallest).toBeGreaterThanOrEqual(12.5);

    // ページ全体は横スクロールしない
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });

  test("1920px: 結果タブの着順・払戻は1200pxで止める（ファン評価2周目）", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1000 });
    // 戸田 2026-09-19 9R（録画の時刻でも結果が出ているレース）
    await page.goto("/race/2026-09-19-02-09");
    await page.locator(".race-tabs-btn", { hasText: "結果" }).click();
    const result = page.locator(".race-result").first();
    await expect(result).toBeVisible({ timeout: 30000 });
    expect(
      await result.evaluate((el) => el.getBoundingClientRect().width),
    ).toBeLessThanOrEqual(1200);
  });

  test("1440x900: 直前情報の展示情報の表は、最後の行まで内側で切れずに見える（ファン評価3周目）", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/race/2026-09-29-16-12");
    await page.locator(".race-tabs-btn", { hasText: "直前情報" }).click();
    const wrapper = page.locator(".rbi-card .drt-table-wrapper").first();
    await expect(wrapper).toBeVisible({ timeout: 30000 });
    // 今節の一周・まわり足・直線まで、15行がそろってから測る（読み込み前は行が少ない）
    await expect(wrapper.locator("tbody tr")).toHaveCount(15, { timeout: 30000 });
    await page.waitForTimeout(1000);
    const m = await wrapper.evaluate((el) => ({
      sh: el.scrollHeight,
      ch: el.clientHeight,
    }));
    expect(m.sh).toBeLessThanOrEqual(m.ch + 1);
  });
});
