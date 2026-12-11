import { test, expect } from "./fixtures.js";

/**
 * レース詳細の AI予想タブの「着順の見込み」「1着・2着の見込み（6×6）」「3連単の全120通り」（outer-boats-alert spec FR-4、モック版15、
 * オーナー承認 2026-12-10）。
 *   - 機能フラグが無ければ出さない。?outer=1 で出す
 *   - 着順の見込みは艇番の順の6行、右に1着%（一番高い艇は太字）、棒の下に2着以内・3着以内。新人の艇も C1 の値で、新人の印を添える
 *   - 6×6 は3着を足した値。押した組の3着の見込みが下に出る
 *   - 120通りは畳み。断りはタブの中で1回
 *   - 行の無いレースは何も出さない。取得の失敗は「データなし」にせず失敗を出す
 * 表はまだ空なので、DB に依存しないよう outer_alert_predictions と予想の API を差し替える。録画の試験は表に行ができてから（plan §7）。
 */

test.describe.configure({ timeout: 120_000 });

const DATE = "2026-09-22";
const RACE_ID = `${DATE}-09-01`;
const entries = [1, 2, 3, 4, 5, 6].map((i) => ({
  number: i,
  name: `テスト選手${i}`,
  grade: "B1",
  age: 30,
  winRate: 5.0,
  localWinRate: 5.0,
  motorNumber: i,
  motor2Rate: 35,
  boatNumber: i,
  boat2Rate: 35,
}));
const edgeData = {
  generatedAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  races: [
    {
      raceId: RACE_ID,
      venueCode: 9,
      venue: "津",
      raceNumber: 1,
      startTime: "23:50",
      raceGrade: "一般",
      raceStage: "予選",
      cancellationStatus: null,
      entries,
      predictions: null,
      exhibitionData: [],
      result: null,
    },
  ],
};

// 1着の見込み w。2着・3着は残りの艇で等しく分ける（和は1）。4号艇は新人
const W = [0.4, 0.2, 0.15, 0.12, 0.08, 0.05];
const ORDER = [1, 2, 3, 4, 5, 6].flatMap((i) =>
  [1, 2, 3, 4, 5, 6].flatMap((j) =>
    j === i
      ? []
      : [1, 2, 3, 4, 5, 6]
          .filter((k) => k !== i && k !== j)
          .map((k) => [i, j, k]),
  ),
);
const TRI = ORDER.map(([i]) => W[i - 1] / 20);
const sumBy = (pred) =>
  [1, 2, 3, 4, 5, 6].map((b) =>
    ORDER.reduce((s, c, n) => s + (pred(c, b) ? TRI[n] : 0), 0),
  );
const ROW = {
  race_id: RACE_ID,
  racer_ids: [4001, 4002, 4003, 5101, 4005, 4006],
  p_win: W,
  p_top2: sumBy((c, b) => c[0] === b || c[1] === b),
  p_top3: sumBy((c, b) => c.includes(b)),
  p_top3_rookie: [null, null, null, 0.41, null, null],
  p_trifecta: TRI,
  alert5_band: null,
  alert6_band: null,
  model_version: "outer_alert_v2",
};

async function serve(page, { row = ROW, fail = false } = {}) {
  await page.addInitScript(() => {
    localStorage.setItem("boatai-language", "ja");
    localStorage.setItem("boatai:cookie-consent", "rejected");
  });
  await page.route("**/api/predictions/**", (route) =>
    route.fulfill({ json: edgeData }),
  );
  await page.route("**/rest/v1/**", (route) =>
    route.fulfill({ status: 200, json: [] }),
  );
  await page.route("**/rest/v1/outer_alert_predictions*", (route) => {
    if (fail) return route.fulfill({ status: 500, json: { message: "boom" } });
    const single = (route.request().headers()["accept"] ?? "").includes(
      "vnd.pgrst.object",
    );
    if (single)
      return row
        ? route.fulfill({ json: row })
        : route.fulfill({ status: 406, json: { code: "PGRST116" } });
    return route.fulfill({ json: row ? [row] : [] });
  });
}

const open = (page, q = "&outer=1") =>
  page.goto(`/race/${RACE_ID}?tab=aiPrediction${q}`);

test("機能フラグが無ければ出さない", async ({ page }) => {
  await serve(page);
  await open(page, "");
  await expect(page.getByText("テスト選手1").first()).toBeVisible({
    timeout: 30000,
  });
  await expect(page.getByTestId("oapc-finish")).toHaveCount(0);
});

test("?outer=1 で着順の見込み・6×6・3着・120通り・断り1回", async ({
  page,
}) => {
  await serve(page);
  await open(page);
  const finish = page.getByTestId("oapc-finish");
  await expect(finish).toBeVisible({ timeout: 30000 });
  const rows = finish.locator(".oapc-row");
  await expect(rows).toHaveCount(6);
  await expect(rows.nth(0)).toContainText("テスト選手1");
  await expect(rows.nth(0).locator(".oapc-win")).toHaveText("40%");
  await expect(rows.nth(0)).toHaveClass(/top/);
  // 1号艇: 2着以内 = 0.4 + (2着が1号艇の組) = 0.4 + 0.6×(1/5) = 52%、3着以内 = 0.4 + 0.6×(2/5) = 64%
  await expect(rows.nth(0).locator(".oapc-sub")).toHaveText(
    "2着以内 52%・3着以内 64%",
  );
  // 新人の4号艇も C1 の値（オーナー 12/10「C1 にそろえる」）。新人の印だけ添える
  // 2着以内 = 0.12 + 0.88×(1/5) = 29.6% → 30%、3着以内 = 0.12 + 0.88×(2/5) = 47.2% → 47%
  await expect(rows.nth(3).locator(".oapc-win")).toHaveText("12%");
  await expect(rows.nth(3).locator(".oapc-sub")).toHaveText(
    "2着以内 30%・3着以内 47%",
  );
  await expect(rows.nth(3)).toContainText("B1・新人");

  const fs = page.getByTestId("oapc-first-second");
  // 1着1号艇・2着2号艇: 0.4/5 = 8.0%。最初は一番高い組（同じ値は先の組）が選ばれている
  const c12 = fs.getByRole("button", { name: "1着1号艇・2着2号艇 8.0%" });
  await expect(c12).toHaveText("8.0");
  await expect(c12).toHaveAttribute("aria-pressed", "true");
  // 向きは公式の2連単の表と同じ: 列（横）が1着・行（縦）が2着（オーナー 12/11）。
  // 最初のマスの行は2着1号艇で、その行の先頭のマスは1着2号艇（1着1号艇は対角で空き）
  await expect(
    fs.getByText("横が1着、縦が2着（2連単の表と同じ向き）"),
  ).toBeVisible();
  const firstRow = fs.locator(".oapc-r").nth(2); // 0 は軸の名前、1 は艇番の丸
  await expect(firstRow.locator("button").first()).toHaveAttribute(
    "aria-label",
    /^1着2号艇・2着1号艇/,
  );
  await expect(
    fs.locator(".oapc-r").nth(3).locator("button").first(),
  ).toHaveAttribute("aria-label", /^1着1号艇・2着2号艇/);
  const third = page.getByTestId("oapc-third");
  await expect(third).toContainText("1-2 のとき3着（8.0%）");
  await expect(third.locator(".oapc-t")).toHaveCount(4);
  await expect(third.locator(".oapc-t").first()).toContainText("25%");
  await fs.getByRole("button", { name: /^1着2号艇・2着1号艇/ }).click();
  await expect(third).toContainText("2-1 のとき3着（4.0%）");

  await expect(
    page.getByText("3連単の全120通りの見込み（高い順）"),
  ).toBeVisible();
  await expect(page.locator(".oapc-all li")).toHaveCount(120);
  await expect(
    page.getByText(
      "舟券の買い目ではありません。結果を保証するものではありません",
    ),
  ).toHaveCount(1);
});

test("行の無いレースは何も出さない", async ({ page }) => {
  await serve(page, { row: null });
  await open(page);
  await expect(page.getByText("テスト選手1").first()).toBeVisible({
    timeout: 30000,
  });
  await expect(page.getByTestId("oapc-finish")).toHaveCount(0);
  await expect(
    page.getByText("AI予想の見込みを読み込めませんでした"),
  ).toHaveCount(0);
});

test("取得の失敗は「データなし」にせず失敗を出す", async ({ page }) => {
  await serve(page, { fail: true });
  await open(page);
  await expect(
    page.getByText("AI予想の見込みを読み込めませんでした"),
  ).toBeVisible({ timeout: 30000 });
});
