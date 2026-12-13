// 「AI用にコピー」の、同じ会場の締切前のレースをまとめてコピー（G1 作り直し 4/5）:
// ボタンが出る条件・押すと複数レースの文がコピーされる・ページを開いただけでも押しても新しい取得をしない
import { test, expect, fetchRecorded } from "../fixtures.js";
import { FIXED_RACE_BEFORE_START, FIXED_RACE_DATE, FIXED_RACE_ID } from "./helpers.js";
import { routeAnalogyV16 } from "../analogy-v16-fixture.js";

const VENUE_CODE = 2; // 戸田（固定のレースの会場）

// 固定のレース（戸田8R）を「当日・発走前」で開く。openFixedRaceBeforeStart は8Rの結果しか外さないので、
// 同じ手順で、戸田の8R以降を結果なし（締切前）にし、10R は中止の確定にして外す。7R以前は結果が出たまま。
// upcoming=false は8Rだけが締切前（ほかは結果が出たまま）
async function openVenue(page, { upcoming, failFull = false, pastDeadline = false }) {
  await page.addInitScript(() => localStorage.setItem("boatai-language", "ja"));
  await page.clock.setFixedTime(FIXED_RACE_BEFORE_START);
  if (failFull) {
    // 日付のフル版の予想データだけ取れない（軽量版は通る＝帯は出る）。直接の RPC もエラーにする
    await page.route("**/rest/v1/rpc/get_predictions_by_date", (route) => route.fulfill({ status: 500, json: {} }));
  }
  await page.route(`**/api/predictions/${FIXED_RACE_DATE}*`, async (route) => {
    if (failFull && !route.request().url().includes("light=true")) return route.abort();
    const response = await fetchRecorded(route);
    const body = await response.json();
    const races = (body.races || []).map((race) => {
      if (race.venueCode !== VENUE_CODE) return race;
      if (race.raceNumber === 8 || (upcoming && race.raceNumber > 8)) {
        // 結果は無いが、締切の時刻が今（13:46）を過ぎているレース（ページを開いてから時間が経った状態）
        if (pastDeadline && race.raceNumber === 9) return { ...race, result: null, startTime: "13:00" };
        return race.raceNumber === 10
          ? { ...race, result: null, cancellationStatus: "confirmed" }
          : { ...race, result: null };
      }
      return race;
    });
    await route.fulfill({ status: response.status(), headers: response.headers(), json: { ...body, races } });
  });
  const fullLoaded = failFull
    ? Promise.resolve()
    : page.waitForResponse(
        (r) => r.url().includes(`/api/predictions/${FIXED_RACE_DATE}`) && !r.url().includes("light=true"),
      );
  await page.goto(`/race/${FIXED_RACE_ID}`);
  await fullLoaded;
}

async function openBand(page, { upcoming = true, failFull = false, pastDeadline = false } = {}) {
  await routeAnalogyV16(page, { preview: false });
  await openVenue(page, { upcoming, failFull, pastDeadline });
  await expect(page.locator(".ai-copy-btn-banner")).toBeVisible({ timeout: 15000 });
  await page.locator(".ai-copy-banner__summary .ai-copy-banner__toggle").click();
}

test.describe("AI用にコピー: 同じ会場の締切前のレースをまとめてコピー", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });
  // 手元で他の作業と同時に回すと開くだけで60秒に近づくので伸ばす（期待は変えない）
  test.setTimeout(150000);

  test("締切前のレースが2つ以上あると、範囲つきのボタンが「変える」の中に出る", async ({ page }) => {
    await openBand(page);
    const batch = page.locator(".ai-copy-banner__batch-btn");
    await expect(batch).toHaveText("戸田の締切前のレースをまとめてコピー（8R〜12R・4レース）");
    await expect(page.locator(".ai-copy-banner__batch")).toContainText("展示・F・L・龍神レーダーの集計は入りません");
    await expect(page.locator(".ai-copy-banner__batch")).toContainText("上の範囲・質問の選択は使いません");
    const box = await batch.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
  });

  test("締切前のレースが1つだけのときはボタンを出さない", async ({ page }) => {
    await openBand(page, { upcoming: false });
    await expect(page.locator(".ai-copy-btn-chip").first()).toBeVisible();
    await expect(page.locator(".ai-copy-banner__batch-btn")).toHaveCount(0);
  });

  test("押すと、締切前のレースだけの出走表データと、まとめての質問と断りがコピーされる", async ({ page }) => {
    await openBand(page);
    await page.locator(".ai-copy-banner__batch-btn").click();
    await expect(page.getByRole("status")).toContainText("コピーしました");
    const text = await page.evaluate(() => navigator.clipboard.readText());
    for (const n of [8, 9, 11, 12]) expect(text).toContain(`第${n}レース`);
    // 結果が出た7R以前と、中止の10Rは入れない
    for (const n of [7, 10]) expect(text).not.toContain(`第${n}レース`);
    expect(text.match(/^\| 項目 \|/gm)).toHaveLength(4);
    expect(text).toContain("上記は戸田の締切前のレースの出走表データです");
    expect(text).toContain("レースの優劣や順位づけはしないでください");
    expect(text).toContain("※過去の実績の値で、結果を保証するものではありません。");
    // 龍神の集計・展示は入れない
    expect(text).not.toContain("龍神レーダーの集計の値");
    // 質問に「どのレースを買うか」の言い方を入れない
    expect(text).not.toMatch(/買うべき|買い|おすすめ|予想してください/);
  });

  test("まとめるための日付の予想データを取れないときは、ボタンの代わりに断りの1行を出す", async ({ page }) => {
    await openBand(page, { failFull: true });
    await expect(page.locator(".ai-copy-banner__batch-btn")).toHaveCount(0);
    await expect(page.locator(".ai-copy-banner")).toContainText(
      "まとめてコピーは今使えません（同じ会場の他のレースのデータを取れませんでした）",
    );
  });

  test("締切の時刻を過ぎたレースは、数にも文にも入らない", async ({ page }) => {
    await openBand(page, { pastDeadline: true });
    await expect(page.locator(".ai-copy-banner__batch-btn")).toHaveText(
      "戸田の締切前のレースをまとめてコピー（8R〜12R・3レース）",
    );
    await page.locator(".ai-copy-banner__batch-btn").click();
    await expect(page.getByRole("status")).toContainText("コピーしました");
    const text = await page.evaluate(() => navigator.clipboard.readText());
    for (const n of [8, 11, 12]) expect(text).toContain(`第${n}レース`);
    for (const n of [7, 9, 10]) expect(text).not.toContain(`第${n}レース`);
    // 各レースの見出しの下に、締切・グレードと節・水面の条件が付く
    expect(text.match(/^- 締切予定: /gm)).toHaveLength(3);
    expect(text.match(/^- 水面の条件: /gm)).toHaveLength(3);
  });

  test("ボタンを押しても、新しい取得をしない", async ({ page }) => {
    const calls = [];
    page.on("request", (req) => {
      const url = req.url();
      if (url.includes("/rest/v1/") || url.includes("/api/")) calls.push(url);
    });
    await routeAnalogyV16(page, { preview: false });
    await openVenue(page, { upcoming: true });
    await expect(page.locator(".ai-copy-btn-banner")).toBeVisible({ timeout: 15000 });
    await page.locator(".ai-copy-banner__summary .ai-copy-banner__toggle").click();
    await expect(page.locator(".ai-copy-banner__batch-btn")).toBeVisible();
    // 「変える」を開いたときに始まる取得（質問の例の部品が持つ分）が落ち着いてから数える。
    // ボタンを出す・押すこと自体が取得を増やさないことを見る
    await page.waitForTimeout(2500);
    const before = calls.length;
    await page.locator(".ai-copy-banner__batch-btn").click();
    await expect(page.getByRole("status")).toContainText("コピーしました");
    await page.waitForTimeout(1000);
    expect(calls.slice(before)).toEqual([]);
    // 開いてから押すまでを通して、ほかのレースの出走表・集計を取っていない。日付の予想データは軽量版とフル版の2回だけ
    expect(calls.filter((u) => /race_id=eq\.2026-09-18-02-(?!08)\d\d/.test(u))).toEqual([]);
    expect(calls.filter((u) => u.includes(`/api/predictions/${FIXED_RACE_DATE}`))).toHaveLength(2);
  });
});
