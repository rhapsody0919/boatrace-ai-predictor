import { test, expect, e2eTodayJST } from "./fixtures.js";
import { stubRacerScopedRuns, runDates, answerRacerRunsFrom203 } from "./racer-scoped-stub.js";

/**
 * 選手ページの最初の画面の要約（BOA-1688 R1）の固定。
 *
 * - 375×812 の最初の画面（viewport の内）に級・勝率・2連率の数字が出て、勝率の隣に期の名前がある
 * - 画面の勝率・2連率は公式の期別成績（racer_period_stats）の最新の期の値と一致する
 * - 優出・優勝は全期の和で、和の最初の期を明記する
 * - 前付けの1行は前付けの走が0の選手では DOM に無い
 * - description に期の名前と勝率が入り、選手ごとに文が違う。title は選手ごとに一意
 *
 * 期別の行はスタブにする（録画の値は期が替わると動く）。4320（A1）と 2878（B1）
 */

const period = (racerId, year, no, extra) => ({
  period_year: year,
  period_no: no,
  calc_from: no === 2 ? `${year - 1}-11-01` : `${year - 1}-05-01`,
  calc_to: no === 2 ? `${year}-04-30` : `${year - 1}-10-31`,
  grade: "A1",
  win_rate: 6.5,
  top2_rate: 40.1,
  starts: 120,
  first_count: 30,
  second_count: 18,
  finals: 1,
  wins: 0,
  avg_st: 0.15,
  ...Object.fromEntries(
    [1, 2, 3, 4, 5, 6].flatMap((c) => [
      [`c${c}_entries`, 20],
      [`c${c}_p1`, 5],
      [`c${c}_p2`, 3],
      [`c${c}_p3`, 2],
      [`c${c}_avg_st`, 0.15],
      [`c${c}_f`, 0],
      [`c${c}_l0`, 0],
      [`c${c}_l1`, 0],
      [`c${c}_k0`, 0],
      [`c${c}_k1`, 0],
    ]),
  ),
  racer_id: racerId,
  ...extra,
});

const STUBS = {
  4320: [
    period(4320, 2026, 2, { win_rate: 7.38, top2_rate: 56.4, starts: 146, finals: 4, wins: 2, c4_f: 1 }),
    period(4320, 2026, 1, { finals: 3, wins: 1 }),
    period(4320, 2019, 2, { finals: 2, wins: 0 }),
  ],
  2878: [
    period(2878, 2026, 2, { grade: "B1", win_rate: 4.21, top2_rate: 18.7, starts: 98, finals: 0, wins: 0 }),
    period(2878, 2025, 2, { grade: "B1", finals: 1, wins: 0 }),
  ],
};

async function stubPeriods(page, racerId) {
  await page.route("**/rest/v1/racer_period_stats?*", (route) =>
    route.fulfill({ json: STUBS[racerId] }),
  );
}

// 前付けの走を作る（2〜6号艇で枠番より内のコースに入った走）。runs 走のうち taken 走が前付け
async function stubFrontTaking(page, { runs, taken }) {
  const dates = runDates(runs);
  const scoped = () =>
    dates.map((date, i) => ({
        race_id: `${date}-02-01`,
        boat_number: 3,
        grade: "A1",
        f_count: 0,
        race_date: date,
        venue_code: 2,
        race_grade: "一般",
        ranks: [1, 2, 3, 4, 5, 6],
        race_status: null,
        winning_technique: "逃げ",
        payout_win: 200,
        // 3号艇が1コースに入れば前付け、3コースなら枠なり
        actual_courses: i < taken ? [2, 3, 1, 4, 5, 6] : [1, 2, 3, 4, 5, 6],
      }));
  await page.route("**/rest/v1/rpc/get_racer_scoped_race_rows*", (route) =>
    route.fulfill({ json: scoped() }),
  );
  // 選手の走の元を get_racer_runs に替えた後も同じ走を返す（R-34）
  await answerRacerRunsFrom203(page, scoped);
}

const descriptionOf = (page) =>
  page.evaluate(
    () => document.querySelector('meta[name="description"]')?.getAttribute("content") ?? "",
  );

async function inViewport(page, locator) {
  const box = await locator.boundingBox();
  const vp = page.viewportSize();
  return Boolean(box) && box.y >= 0 && box.y + box.height <= vp.height;
}

test.use({ viewport: { width: 375, height: 812 } });

test("A1（4320）: 最初の画面に級・勝率・2連率と期の名前、値は公式の期別と一致、前付けの1行", async ({
  page,
}) => {
  await stubPeriods(page, 4320);
  await stubFrontTaking(page, { runs: 20, taken: 3 });
  await page.goto("/racer/4320");
  const block = page.getByTestId("racer-summary");
  await expect(page.getByTestId("racer-summary-win-rate")).toHaveText("7.38");
  await expect(page.getByTestId("racer-summary-top2-rate")).toHaveText("56.4%");
  await expect(page.getByTestId("racer-summary-grade")).toHaveText(/^[AB][12]$/);
  // 枠1（今の級）: 見出しの右に級の使われる終わり、下に値を決めた期間・走数・公式の呼び名（データから組んだ文字列）。
  // 値ごとの札「公式 2026年後期」は外した（2026-12-02 オーナー決定。期の名前は枠の下の1文に1回だけ）
  const current = page.getByTestId("racer-summary-current");
  await expect(current).toContainText("今の級");
  await expect(current).toContainText("2026年12月まで");
  await expect(current).toContainText("← 2025年11月〜2026年4月の成績（146走、公式の呼び名「2026年後期」。F はこの期間の本数）");
  await expect(page.getByTestId("racer-summary-avg-st")).toHaveText("0.15");
  // 次の期の行が無い選手では枠2を出さない
  await expect(page.getByTestId("racer-summary-next")).toHaveCount(0);
  // F 数は最新の期のコース別 F の和
  await expect(page.getByTestId("racer-summary-f")).toHaveText("1");
  // 優出・優勝は全期の和で、最初の期を明記する
  await expect(page.getByTestId("racer-summary-finals")).toHaveText(
    "優出 9・優勝 3（2019年後期からの和）",
  );
  await expect(page.getByTestId("racer-summary-front")).toHaveText(
    "前付け 15%（20走中3走）",
  );
  // 数字の要素3つ（級・勝率・2連率）が viewport の内
  for (const id of ["racer-summary-grade", "racer-summary-win-rate", "racer-summary-top2-rate", "racer-summary-avg-st", "racer-summary-f"]) {
    expect(await inViewport(page, page.getByTestId(id)), id).toBe(true);
  }
  // 枠番別の回収率は最初の画面に出さない
  await expect(block).not.toContainText("回収率");
  await expect(block).not.toContainText("競艇");
  // プロフィールは登録番号・支部・登録期だけ見せ、残りは畳む
  await expect(page.locator(".racer-profile-more")).not.toHaveAttribute("open", "");
  await expect(
    page.locator(".racer-profile-card > .racer-profile-facts-grid .racer-profile-fact strong"),
  ).toHaveText(["登録番号", "支部", "登録期"]);

  await expect.poll(() => descriptionOf(page)).toContain(
    "2026年後期の勝率 7.38・2連率 56.4%・優出 4・優勝 2。",
  );
  await expect(page).toHaveTitle(/勝率7\.38・決まり手/);
  const ld = await page
    .locator('script[type="application/ld+json"]')
    .evaluateAll((nodes) =>
      nodes.map((n) => JSON.parse(n.textContent)).find((d) => d["@type"] === "ProfilePage"),
    );
  expect(ld.dateModified).toBe("2026-04-30");
});

test("B1（2878）: 前付けの走が0なら1行を DOM に置かない。description と title は A1 の選手と違う", async ({
  page,
}) => {
  await stubPeriods(page, 2878);
  // 走は全部1号艇（前付けの母数に入らない）
  await stubRacerScopedRuns(page, [{ date: "2026-01-05", venue: 2, rr: 1, course: 1, rank1: 1, technique: "逃げ" }]);
  await page.goto("/racer/2878");
  await expect(page.getByTestId("racer-summary-win-rate")).toHaveText("4.21");
  await expect(page.getByTestId("racer-summary-top2-rate")).toHaveText("18.7%");
  await expect(page.getByTestId("racer-summary-finals")).toHaveText(
    "優出 1・優勝 0（2025年後期からの和）",
  );
  // 前付けの取得が終わってから（「前付けの傾向」の節の文が出てから）無いことを見る
  await expect(page.getByTestId("racer-front-taking")).toContainText("0走");
  await expect(page.getByTestId("racer-summary-front")).toHaveCount(0);
  for (const id of ["racer-summary-grade", "racer-summary-win-rate", "racer-summary-top2-rate"]) {
    expect(await inViewport(page, page.getByTestId(id)), id).toBe(true);
  }
  await expect.poll(() => descriptionOf(page)).toContain("2026年後期の勝率 4.21・2連率 18.7%・優出 0・優勝 0。");
  await expect(page).toHaveTitle(/勝率4\.21・決まり手/);
});

// 出走表の勝率（#3258 の #2）は出走表の月を含む6か月の窓で、公式の期とは別物。大きく出さず（2026-12-02 オーナー決定「3つの枠」）、
// 注の中に日付つきで置いて期間が違うと断る。2連率と F は出さない（出走表の F は期をまたぐと0に戻るので、
// 公式の期の F と並べると読み違える。F は枠の中の公式の値だけ）
async function stubLatestEntry(page, row) {
  await page.route("**/rest/v1/race_entries?*", (route) => {
    const url = route.request().url();
    if (url.includes("global_2rate") && url.includes("f_count") && url.includes("limit=1")) {
      return route.fulfill({ json: row });
    }
    return route.fallback();
  });
}

test("出走表の勝率は大きく出さず、日付つきで注の中に置いて期間が違うと断る", async ({ page }) => {
  const today = e2eTodayJST();
  await stubPeriods(page, 4320);
  await stubLatestEntry(page, { race_id: `${today}-02-01`, win_rate: 8.12, global_2rate: 61.5, f_count: 1 });
  await page.goto("/racer/4320");
  const note = page.getByTestId("racer-summary-note");
  await expect(note).toHaveText(
    `勝率は着順点（一般戦は1着10点〜6着1点）の平均で、1着の割合ではありません。出走表の勝率（${today.slice(5).replace("-", "/")} は 8.12）は、その出走表の月を含む6か月の成績で、期間が違います`,
  );
  await expect(note).not.toContainText("今期");
  // 旧: 出走表の1行（racer-summary-latest）を大きく出し、公式の値を小さく・F を淡くしていた。逆にした
  await expect(page.getByTestId("racer-summary-latest")).toHaveCount(0);
  const block = page.getByTestId("racer-summary");
  await expect(block.getByText("8.12")).toHaveCount(1);
  await expect(block).not.toContainText("61.5");
  const size = (loc) => loc.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(await size(page.getByTestId("racer-summary-win-rate"))).toBeGreaterThan(await size(note));
  const weight = (loc) => loc.evaluate((el) => Number(getComputedStyle(el).fontWeight));
  expect(await weight(page.getByTestId("racer-summary-f"))).toBeGreaterThanOrEqual(600);
  // 枠の中の値は公式の期のまま
  await expect(page.getByTestId("racer-summary-win-rate")).toHaveText("7.38");
  for (const id of ["racer-summary-current", "racer-summary-note"]) {
    expect(await inViewport(page, page.getByTestId(id)), id).toBe(true);
  }
});

test("期をまたいだ出走表でも日付つきの勝率だけを注に出し、F・2連率は出さない", async ({ page }) => {
  await stubPeriods(page, 2878);
  // 2026-10-01 は 5/1〜10/31 の期。録画の今日（11月以降）とは別の期
  await stubLatestEntry(page, { race_id: "2026-10-01-02-01", win_rate: 4.5, global_2rate: 20.25, f_count: 2 });
  await page.goto("/racer/2878");
  const note = page.getByTestId("racer-summary-note");
  await expect(note).toContainText("出走表の勝率（10/01 は 4.50）は、その出走表の月を含む6か月の成績");
  await expect(note).not.toContainText("F");
  await expect(page.getByTestId("racer-summary")).not.toContainText("20.3");
});

test("出走表の勝率が出ないとき（0.00 の新人など）、注は括弧の中を出さない", async ({ page }) => {
  await stubPeriods(page, 2878);
  await stubLatestEntry(page, { race_id: `${e2eTodayJST()}-02-01`, win_rate: 0, global_2rate: 0, f_count: 0 });
  await page.goto("/racer/2878");
  await expect(page.getByTestId("racer-summary-current")).toContainText("98走");
  await expect(page.getByTestId("racer-summary-note")).toContainText("出走表の勝率は、その出走表の月を含む6か月の成績で、期間が違います");
  await expect(page.getByTestId("racer-summary-note")).not.toContainText("出走表の勝率（");
});

// 枠2: 公式が発表済みの次の期（今日が2026年後期なら2027年前期）。行があり出走>0のときだけ。太い枠は枠1だけ
test("次の期の行があれば枠2に級・値・期間を出し、枠1だけ太い枠にする", async ({ page }) => {
  STUBS[3941] = [
    period(3941, 2026, 2, { grade: "B1", win_rate: 5.32, top2_rate: 36.5, starts: 93, avg_st: 0.17 }),
    period(3941, 2027, 1, { grade: "B1", win_rate: 3.75, top2_rate: 22.9, starts: 96, avg_st: 0.18, c2_f: 1 }),
  ];
  await stubPeriods(page, 3941);
  await page.goto("/racer/3941");
  const next = page.getByTestId("racer-summary-next");
  await expect(next).toContainText("2027年1月から B1");
  await expect(next).toContainText("公式発表");
  await expect(page.getByTestId("racer-summary-next-win-rate")).toHaveText("3.75");
  await expect(page.getByTestId("racer-summary-next-top2-rate")).toHaveText("22.9%");
  await expect(page.getByTestId("racer-summary-next-avg-st")).toHaveText("0.18");
  await expect(page.getByTestId("racer-summary-next-f")).toHaveText("1");
  await expect(next).toContainText("← 2026年5月〜2026年10月の成績（96走、「2027年前期」。F はこの期間の本数）");
  // 枠1は今日の期のまま（次の期の値で上書きしない）
  await expect(page.getByTestId("racer-summary-win-rate")).toHaveText("5.32");
  const border = (loc) => loc.evaluate((el) => parseFloat(getComputedStyle(el).borderTopWidth));
  expect(await border(page.getByTestId("racer-summary-current"))).toBeGreaterThan(await border(next));
});

test("次の期の行の出走が0なら枠2を出さない", async ({ page }) => {
  STUBS[3941] = [
    period(3941, 2026, 2, { grade: "B1" }),
    period(3941, 2027, 1, { grade: "B1", starts: 0, win_rate: null, top2_rate: null }),
  ];
  await stubPeriods(page, 3941);
  await page.goto("/racer/3941");
  await expect(page.getByTestId("racer-summary-win-rate")).toHaveText("6.50");
  await expect(page.getByTestId("racer-summary-next")).toHaveCount(0);
});

// 新人・長期休みで今日の期の行が無い（ファン評価 #4078 の P2: 頭が空で壊れて見えた）。理由を一言、級は選手の今の級、次の期は出せるなら出す
test("今日の期に出走が無い選手は、その期の月の範囲と呼び名で「出走なし」と書き、枠2は出す", async ({ page }) => {
  STUBS[3941] = [
    period(3941, 2026, 2, { starts: 0, win_rate: null, top2_rate: null }),
    period(3941, 2027, 1, { grade: "B2", win_rate: 2.5, top2_rate: 10, starts: 12 }),
  ];
  await stubPeriods(page, 3941);
  await page.goto("/racer/3941");
  const current = page.getByTestId("racer-summary-current");
  await expect(page.getByTestId("racer-summary-current-empty")).toHaveText("2025年11月〜2026年4月（公式の呼び名「2026年後期」）は出走なし");
  await expect(current).toContainText("今の級");
  await expect(current).toContainText("2026年12月まで");
  await expect(page.getByTestId("racer-summary-win-rate")).toHaveCount(0);
  await expect(page.getByTestId("racer-summary-next")).toContainText("2027年1月から B2");
});

test("「級はいつ決まる？」は既定で閉じ、開くと前期・後期の対応が2行出る", async ({ page }) => {
  await stubPeriods(page, 4320);
  await page.goto("/racer/4320");
  const how = page.getByTestId("racer-summary-how");
  await expect(how).not.toHaveAttribute("open", "");
  await expect(how.locator("summary")).toHaveText("級はいつ決まる？（前期・後期のしくみ）");
  await how.locator("summary").click();
  await expect(how).toContainText("半年ごとに見直されます。半年分の成績で決まり、2か月後から半年間使われます");
  await expect(how.locator("li")).toHaveText([
    "5月〜10月の成績 → 前期の級（翌年1月〜6月）",
    "11月〜翌年4月の成績 → 後期の級（その4月と同じ年の7月〜12月。呼び名の年は級を使う年）",
  ]);
});

// 狭い幅で4つの値（勝率・2連対率・平均ST・F）が各枠の中の1行に収まり、隣の欄に重ならない（2026-11-23 本番の撮影、visual-designer P1）
// 名前は前と同じ（3つの枠でも幅ごとの横あふれ・重なりは要る確かめ。1行に収まるかを足した）
for (const width of [320, 375]) test(`${width}px で要約の各欄が横にはみ出さず、隣と重ならない`, async ({ page }) => {
  await page.setViewportSize({ width, height: 812 });
  const today = e2eTodayJST();
  await stubPeriods(page, 4320);
  await stubLatestEntry(page, { race_id: `${today}-02-01`, win_rate: 8.12, global_2rate: 61.5, f_count: 1 });
  await page.goto("/racer/4320");
  await expect(page.getByTestId("racer-summary-note")).toBeVisible();
  const boxes = await page.locator(".racer-summary__stat").evaluateAll((nodes) =>
    nodes.map((n) => {
      const r = n.getBoundingClientRect();
      const kids = [...n.querySelectorAll("dt, dt *, dd")].map((k) => k.getBoundingClientRect());
      return { top: r.top, left: r.left, right: r.right, maxRight: Math.max(...kids.map((k) => k.right)) };
    }),
  );
  for (const b of boxes) expect(b.maxRight).toBeLessThanOrEqual(b.right + 0.5);
  // 同じ行で隣り合う欄は重ならない
  const rows = boxes.toSorted((a, b) => a.top - b.top || a.left - b.left);
  for (let i = 1; i < rows.length; i++) {
    if (Math.abs(rows[i].top - rows[i - 1].top) < 2) expect(rows[i].left).toBeGreaterThanOrEqual(rows[i - 1].right);
  }
  // 1つの枠の4つの値は同じ行（折り返さない）
  expect(new Set(rows.slice(0, 4).map((r) => Math.round(r.top))).size).toBe(1);
});
