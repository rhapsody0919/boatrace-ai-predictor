import { test, expect, fetchRecorded } from "./fixtures.js";
import {
  THINKING_ASSIST_RACE,
  routeThinkingAssistV16,
} from "./thinking-assist-fixture.js";

/**
 * 思考アシスト（BOA-430）の状態の出し分け。PR3 #1308 の Codex 独立レビュー（依頼27）で実在を確かめた指摘の再現テスト。
 *   F01/F02 一部の取得の失敗を「発売後に出る」「展示前」「段が無い」と取り違えない（FR-11、screens「取得の失敗」）
 *   F03 DB の展示で分かった欠場でも v16 の部分を出さず、外した組を知らせる（screens「欠場があった」・D-38）
 *   F04 タップ領域 44px（N-6）、F05 ヘッダーの件数にラウンド（D-37）、F06 会場の全レースの細い点線（FR-2）
 *   F07 中止のレースの買い目レンズ（D-38）、F08 レンズの固定位置が共通のヘッダーに隠れない（N-1）
 *   U05 最低額の点数はオッズのある組だけで数える
 * 例のレースは 2026-10-06 徳山10R（準優勝戦）。出走表・展示・オッズは録画（本番の実データ）、v16 は固定データ
 */

const RACE_ID = THINKING_ASSIST_RACE;
const URL_ = `/race/${RACE_ID}/assist`;

const lensTab = (page, name) =>
  page
    .getByRole("tablist", { name: "見方" })
    .getByRole("tab", { name, exact: true });
const candidate = (page, boat, pos) =>
  page.getByRole("button", { name: `${boat}号艇を${pos}着の候補に` });
const footer = (page) => page.getByRole("region", { name: "買い目" });
const roughBtn = (page) =>
  page.getByRole("button", { name: "堅い？荒れる？の材料" });

async function open(page) {
  await page.goto(URL_);
  await expect(page.getByRole("tablist", { name: "見方" })).toBeVisible({
    timeout: 20000,
  });
}

/**
 * exhibition_data の録画の応答を加工する（欠場など）。対象は展示の基本（getRaceExhibitionBasics、select に
 * start_flag を含む。整備の問い合わせの prev_start_timing と取り違えないよう start_timing では見ない）だけ。PR4 で足した整備の問い合わせ（体重・チルト・展示の進入）は録画に無く本番へ素通しなので、
 * ここで止めるとテストの終わった後に応答が返って落ちる（CI の F03）。そちらは録画の再生へ回す
 */
async function routeExhibition(page, edit, gate = null) {
  await page.route("**/rest/v1/exhibition_data*", async (route) => {
    if (!route.request().url().includes("start_flag")) return route.fallback();
    try {
      const res = await fetchRecorded(route);
      const rows = await res.json();
      if (gate) await gate;
      await route.fulfill(res.fulfillOptions({ json: edit(rows) }));
    } catch (e) {
      // 録画に無いときは本番へ素通しする（fixtures.js の fetchRecorded）。その途中でテストが終わると
      // 「route.fetch: Target page, context or browser has been closed」になる（#1400 の CI、指摘12）。
      // ページを閉じた後の失敗だけは無視する。ほかの失敗はそのまま落とす
      if (page.isClosed() || /has been closed/.test(String(e?.message))) return;
      throw e;
    }
  });
}

test.describe("思考アシスト: 状態の出し分け（Codex 依頼27）", () => {
  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page);
  });

  test("BOA-839: 軸の会場の札と級の並びの説明の呼び名がそろう", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page, {
      overrides: {
        facts: (body) => {
          body.facts["VC:18:2-2-2-0:1B1"].n = 300;
          return body;
        },
      },
    });
    await open(page);
    await expect(
      page.getByText("徳山・級の並びが同じ（1号艇がB1）", { exact: false }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "徳山・級の並びが同じ: 1号艇は B1、ほかの5艇は A1 が2艇・A2 が2艇・B1 が1艇（どの枠にいたかは問わない）",
        { exact: false },
      ),
    ).toHaveCount(1);
    await expect(
      page.getByText("全国・級の並びが同じ: 1号艇は B1", { exact: false }),
    ).toHaveCount(1);
    // 「?」も会場名の用語を開く（全国の説明にならない。食い違いの再発防止）
    await page
      .getByRole("button", { name: "徳山・級の並びが同じとは" })
      .click();
    await expect(
      page.getByRole("heading", { name: "徳山・級の並びが同じ" }),
    ).toBeVisible();
    await expect(
      page.getByText("徳山の過去レース（2019/4/1〜）で", { exact: false }),
    ).toBeVisible();
  });

  test("F01: オッズの取得に失敗したら「発売後に出る」と断定せず、失敗を出す", async ({
    page,
  }) => {
    await page.route("**/rest/v1/race_odds*", (route) =>
      route.fulfill({ status: 500, json: { message: "boom" } }),
    );
    await open(page);
    await lensTab(page, "買い目").click();
    await expect(
      page.getByText("オッズは表示できませんでした", { exact: false }).first(),
    ).toBeVisible();
    await expect(page.getByText("オッズは発売後に出る")).toHaveCount(0);
  });

  test("F02: 展示の取得に失敗したら、展示前として黙らず失敗を出す", async ({
    page,
  }) => {
    await page.route("**/rest/v1/exhibition_data*", (route) =>
      route.fulfill({ status: 500, json: { message: "boom" } }),
    );
    await open(page);
    await expect(
      page.getByText("展示は表示できませんでした", { exact: false }),
    ).toBeVisible();
  });

  test("F02: 展示後の類似レースの取得に失敗したら、出走表の時点の値に戻さず失敗を出す", async ({
    page,
  }) => {
    await page.route("**/api/analogy/similar/**", (route) => {
      const stage = new URL(route.request().url()).searchParams.get("stage");
      if (stage === "exhibition")
        return route.fulfill({ status: 500, json: { error: "boom" } });
      return route.fallback();
    });
    await open(page);
    await roughBtn(page).click();
    const sheet = page.getByRole("dialog");
    await expect(
      sheet.getByText("類似レースは表示できませんでした", { exact: false }),
    ).toBeVisible();
    await expect(sheet.getByText(/類似レース\d+件/)).toHaveCount(0);
  });

  test("F03: DB の展示で欠場が分かったら、v16 の状態が欠場でなくても過去レースの傾向を出さない", async ({
    page,
  }) => {
    await routeExhibition(page, (rows) =>
      rows.map((r) => (r.boat_number === 4 ? { ...r, is_absent: true } : r)),
    );
    await open(page);
    await expect(
      page.getByText("欠場があったため、過去レースの傾向は出していません"),
    ).toBeVisible();
    await expect(roughBtn(page)).toHaveCount(0);
    await lensTab(page, "買い目").click();
    await expect(candidate(page, 4, 1)).toHaveCount(0);
  });

  test("F03: 欠場が分かる前に組んだ組は外し、外したことを1行で知らせる", async ({
    page,
  }) => {
    let release;
    const gate = new Promise((r) => (release = r));
    await routeExhibition(
      page,
      (rows) =>
        rows.map((r) => (r.boat_number === 4 ? { ...r, is_absent: true } : r)),
      gate,
    );
    await open(page);
    await lensTab(page, "買い目").click();
    await candidate(page, 1, 1).click();
    await candidate(page, 2, 2).click();
    await candidate(page, 4, 2).click();
    await candidate(page, 3, 3).click();
    await expect(footer(page)).toContainText("（2点）");
    release();
    await expect(footer(page)).toContainText("4号艇の欠場で1点を外しました");
    await expect(footer(page)).toContainText("3連単 1-2-3（1点）");
  });

  test("F05: 準優勝戦に絞った件数は、ヘッダーの枠にもラウンドを添える", async ({
    page,
  }) => {
    await open(page);
    await expect(roughBtn(page)).toContainText("準優勝戦 112件");
  });

  test("F06: 堅い？荒れる？の材料に会場の全レースを参考の細い点線で並べる", async ({
    page,
  }) => {
    await open(page);
    await roughBtn(page).click();
    const sheet = page.getByRole("dialog");
    await expect(
      sheet.getByText("細い点線＝徳山の全レース（参考）", { exact: false }),
    ).toBeVisible();
    await expect(
      sheet.getByText(/徳山の全レース: 1号艇の1着 \d+%・万舟 \d+%/),
    ).toBeVisible();
  });

  test("F07: 中止のレースは買い目レンズに中止だけを出す", async ({ page }) => {
    await page.route("**/api/predictions/**", async (route) => {
      const res = await fetchRecorded(route);
      const body = await res.json();
      for (const r of body.races ?? [])
        if (r.raceId === RACE_ID) {
          r.cancellationStatus = "confirmed";
          r.result = null;
        }
      await route.fulfill(res.fulfillOptions({ json: body }));
    });
    // 出走表は軽量版→完全版の2回取る。完全版が届く前にテストを終えると、取得中の route が閉じたページで落ちる
    const full = page.waitForResponse(
      (r) =>
        r.url().includes("/api/predictions/") && !r.url().includes("light"),
      { timeout: 60000 },
    );
    await open(page);
    await full;
    await lensTab(page, "買い目").click();
    await expect(page.getByText("このレースは中止です")).toBeVisible();
    await expect(candidate(page, 1, 1)).toHaveCount(0);
    await expect(footer(page)).toHaveCount(0);
  });

  test("U05: オッズの無い組があるとき、最低額の点数はオッズのある組だけで数える", async ({
    page,
  }) => {
    await page.route("**/rest/v1/race_odds*", async (route) => {
      const res = await fetchRecorded(route);
      const rows = await res.json();
      for (const row of rows)
        if (row.trifecta_all) delete row.trifecta_all["1-2-4"];
      await route.fulfill(res.fulfillOptions({ json: rows }));
    });
    await open(page);
    await lensTab(page, "買い目").click();
    await candidate(page, 1, 1).click();
    await candidate(page, 2, 2).click();
    await candidate(page, 3, 3).click();
    await candidate(page, 4, 3).click();
    await page
      .getByRole("button", { name: "マークシートを開く", exact: true })
      .click();
    const sheet = page.getByRole("dialog", { name: "マークシート" });
    await sheet.getByRole("spinbutton", { name: "予算" }).fill("50");
    await expect(sheet.getByText("1点には最低100円")).toBeVisible();
  });
});

test.describe("思考アシスト: 承認モックとの差（mock-diff-checker）", () => {
  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page);
  });

  test("ヘッダーに一般のグレードの札を出す（承認モック v7）", async ({
    page,
  }) => {
    await open(page);
    await expect(
      page.locator("header").getByText("一般", { exact: true }),
    ).toBeVisible();
  });

  test("図の右端の印は何着の候補をハイフンでつなぐ（「2-3着」）", async ({
    page,
  }) => {
    await open(page);
    await lensTab(page, "買い目").click();
    await candidate(page, 2, 2).click();
    await candidate(page, 2, 3).click();
    await lensTab(page, "軸").click();
    await expect(
      page.getByRole("button", { name: /^2号艇: 2・3着の候補/ }),
    ).toHaveText("2-3着");
  });
});

test.describe("思考アシスト: ファン評価 1周目", () => {
  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page);
  });

  test("指摘1: 平均ST は期間（直近30走）を名前に書く", async ({ page }) => {
    await open(page);
    await expect(
      page.getByRole("button", {
        name: "平均ST（直近30走） 0.132、6艇で比べる",
      }),
    ).toBeVisible();
  });

  test("指摘13: 終わったレースのオッズは「締切まで動く」と書かない", async ({
    page,
  }) => {
    await open(page);
    await lensTab(page, "買い目").click();
    await candidate(page, 1, 1).click();
    await candidate(page, 2, 2).click();
    await candidate(page, 3, 3).click();
    await page
      .getByRole("button", { name: "マークシートを開く", exact: true })
      .click();
    const sheet = page.getByRole("dialog", { name: "マークシート" });
    await expect(sheet.getByText(/確定オッズではない/)).toBeVisible();
    await expect(sheet.getByText(/締切まで(動く|変わる)/)).toHaveCount(0);
  });
});

test.describe("思考アシスト: v16 の保存が無いレース（ファン評価 1周目 指摘3）", () => {
  test("平均ST を「記録なし」と書かない（記録が無いのではなく、データが無い）", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page, {
      overrides: { facts: () => ({ status: "not_saved" }) },
    });
    await open(page);
    await expect(
      page.getByText(
        "このレースは、過去レースの傾向を表示できるデータがありません",
      ),
    ).toBeVisible();
    await expect(page.getByRole("figure").getByText("記録なし")).toHaveCount(0);
    await lensTab(page, "展開").click();
    await page.getByRole("button", { name: "展示前", exact: true }).click();
    await expect(page.getByRole("figure").getByText("記録なし")).toHaveCount(0);
  });
});

test.describe("思考アシスト: ファン評価 2周目", () => {
  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page);
  });

  test("指摘8: 一般戦はラウンドとグレードの「一般」を2つ並べない", async ({
    page,
  }) => {
    // v16 のラウンドも一般戦に（v16 にラウンドがあればそれで決まるため。依頼25 F01）
    await routeThinkingAssistV16(page, {
      overrides: {
        facts: (body) => ({
          ...body,
          today: { ...body.today, round: "other" },
        }),
      },
    });
    await page.route("**/api/predictions/**", async (route) => {
      const res = await fetchRecorded(route);
      const body = await res.json();
      for (const r of body.races ?? [])
        if (r.raceId === RACE_ID) r.raceStage = "一般";
      await route.fulfill(res.fulfillOptions({ json: body }));
    });
    const full = page.waitForResponse(
      (r) =>
        r.url().includes("/api/predictions/") && !r.url().includes("light"),
      { timeout: 60000 },
    );
    await open(page);
    await full;
    await expect(
      page.locator(".ta-header").getByText("一般", { exact: true }),
    ).toHaveCount(1);
  });

  test("P3: 形の正しくない raceId（13R）は読み込み中に残さず「表示できるデータがありません」", async ({
    page,
  }) => {
    await page.goto("/race/2026-10-06-18-13/assist");
    await expect(
      page.getByText("このレースは表示できるデータがありません"),
    ).toBeVisible({ timeout: 15000 });
  });
});

test.describe("思考アシスト: ファン評価 3周目", () => {
  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page);
  });

  test("指摘10: 展示前・展示後を切り替えても、切り替えのボタンの位置が動かない", async ({
    page,
  }) => {
    await open(page);
    const pos = () =>
      page
        .getByRole("group", { name: "時点" })
        .evaluate((el) => Math.round(el.getBoundingClientRect().right));
    const post = await pos();
    await page.getByRole("button", { name: "展示前", exact: true }).click();
    expect(await pos()).toBe(post);
  });

  test("指摘11: 表示できないレースからレース一覧へ戻れる", async ({ page }) => {
    await page.goto("/race/2026-10-06-18-13/assist");
    await expect(
      page.getByRole("main").getByRole("link", { name: "レース一覧へ戻る" }),
    ).toHaveAttribute("href", "/");
  });

  test("指摘12: 目盛りの外の値の数字は図の右端からはみ出さない", async ({
    page,
  }) => {
    // 図は展示後も平均ST（このコース）なので（spec D-47 (1)）、4号艇の平均ST を .320（目盛りの外）に差し替える。
    // 後から足した route が先に使われるので、beforeEach の固定の応答より優先される
    await routeThinkingAssistV16(page, {
      overrides: {
        facts: (body) => {
          body.today.course_st.course[3] = 0.32;
          if (body.today.course_st.course_filled)
            body.today.course_st.course_filled[3] = 0.32;
          return body;
        },
      },
    });
    await open(page);
    await lensTab(page, "展開").click();
    // 差し替えた値が図に出るまで待ってから測る（待たないと差し替えの前の図を測って空振りで通る。#1400 の CI）
    await expect(
      page.locator(".ta-lane").nth(3).locator(".ta-track-val"),
    ).toHaveText(".320");
    const over = await page.evaluate(() =>
      [...document.querySelectorAll(".ta-track")]
        .map((t) => {
          const v = t.querySelector(".ta-track-val");
          return v
            ? v.getBoundingClientRect().right - t.getBoundingClientRect().right
            : 0;
        })
        .filter((d) => d > 0.5),
    );
    expect(over).toEqual([]);
  });
});

test.describe("思考アシスト: ユーザー決定（2026-10-08）", () => {
  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page);
  });

  test("オッズがまだ無いときは「締切の約1時間前から出る」（発売後とは書かない）", async ({
    page,
  }) => {
    await page.route("**/rest/v1/race_odds*", (route) =>
      route.fulfill({ json: [] }),
    );
    await open(page);
    await lensTab(page, "買い目").click();
    await expect(
      page
        .getByText(
          "オッズは締切の約1時間前から出る（朝の早いレースは遅れることがある）",
        )
        .first(),
    ).toBeVisible();
    await expect(page.getByText(/発売後/)).toHaveCount(0);
  });

  test("軸レンズの平均ST の札に期間を出す（「ST(30走)」）", async ({
    page,
  }) => {
    await open(page);
    await expect(
      page.getByRole("button", { name: /^平均ST（直近30走） 0\.132/ }),
    ).toContainText("ST(30走)");
  });

  test("「数える」を使わず「集めたレースは2通り」", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "堅い？荒れる？の材料" }).click();
    const sheet = page.getByRole("dialog");
    await expect(
      sheet.getByRole("button", { name: "集めたレースは2通り" }),
    ).toBeVisible();
    await expect(page.getByText(/数え/)).toHaveCount(0);
  });

  test("級の並びの呼び名の近くに今日の値の例と注記（単位つき、枠は問わない）", async ({
    page,
  }) => {
    const note =
      "全国・級の並びが同じ: 1号艇は B1、ほかの5艇は A1 が2艇・A2 が2艇・B1 が1艇（どの枠にいたかは問わない）";
    await open(page);
    await expect(
      page
        .getByRole("region", { name: "このレースは堅い？荒れる？" })
        .getByText(note),
    ).toBeVisible();
    await page.getByRole("button", { name: "堅い？荒れる？の材料" }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByText(note)).toBeVisible();
    await expect(page.getByText(/固定|入れ替わってもOK/)).toHaveCount(0);
  });

  test("集めたレースの表の「2〜6号艇の級」の行に、級の並びの絵を小さく置く", async ({
    page,
  }) => {
    await open(page);
    await page.getByRole("button", { name: "堅い？荒れる？の材料" }).click();
    const sheet = page.getByRole("dialog");
    await sheet.getByRole("button", { name: "集めたレースは2通り" }).click();
    const row = sheet.getByRole("row", { name: /2〜6号艇の級/ });
    await expect(row).toContainText(
      "2〜6号艇の級（A1 が2艇・A2 が2艇・B1 が1艇、どの枠かは問わない）",
    );
    await expect(
      row.getByRole("img", { name: /1号艇は枠も級（B1）も同じ/ }),
    ).toBeVisible();
  });
});

test.describe("思考アシスト: シートのフォーカス（Codex 依頼27 U03）", () => {
  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page);
  });

  test("U03: シートを開いている間は、Tab・Shift+Tab で背後の共通ヘッダーへ抜けない", async ({
    page,
  }) => {
    await open(page);
    await page
      .getByRole("button", { name: "マークシートを開く", exact: true })
      .click();
    const inSheet = () =>
      page.evaluate(() =>
        Boolean(document.activeElement?.closest('[role="dialog"]')),
      );
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press("Tab");
      expect(await inSheet(), `Tab ${i + 1}回目`).toBe(true);
    }
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press("Shift+Tab");
      expect(await inSheet(), `Shift+Tab ${i + 1}回目`).toBe(true);
    }
  });
});

test.describe("思考アシスト: 375px の押せる範囲と固定位置（Codex 依頼27 F04・F08）", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page);
  });

  test("F04: 小さく見えるボタンも、上下（候補の印は左右も）22px 離れた所で押せる", async ({
    page,
  }) => {
    await open(page);
    // 押せる範囲: 中心から dx・dy ずらした点の一番上の要素が、そのボタン（か中身）か
    const hit = (selector, dirs) =>
      page.evaluate(
        ({ selector, dirs }) => {
          const el = document.querySelector(selector);
          if (!el) return `${selector} が無い`;
          // 固定のレンズ・フッターの下に入ると、その上の点は押せない（フッターが上に来る）ので、画面の中央に送ってから測る
          el.scrollIntoView({ block: "center" });
          const r = el.getBoundingClientRect();
          const cx = r.left + r.width / 2;
          const cy = r.top + r.height / 2;
          const miss = dirs.filter(([dx, dy]) => {
            const t = document.elementFromPoint(cx + dx, cy + dy);
            return !(t && el.contains(t));
          });
          return miss.length ? `${selector} ${JSON.stringify(miss)}` : null;
        },
        { selector, dirs },
      );
    const V = [
      [0, -21],
      [0, 21],
    ];
    const HV = [...V, [-21, 0], [21, 0]];
    const misses = [
      await hit(".ta-seg button", V),
      await hit(".ta-lane:nth-of-type(3) .ta-num-btn", V),
      await hit(".ta-lane:nth-of-type(3) .ta-add", HV),
    ];
    await lensTab(page, "買い目").click();
    misses.push(await hit(".ta-lane:nth-of-type(3) .ta-pos3 button", V));
    expect(misses.filter(Boolean)).toEqual([]);
  });

  test("指摘7: 展開レンズの展示ST の数字は点に重ならない", async ({ page }) => {
    await open(page);
    await lensTab(page, "展開").click();
    const overlaps = await page.evaluate(() =>
      [...document.querySelectorAll(".ta-track")]
        .map((t) => {
          const v = t.querySelector(".ta-track-val");
          const d = t.querySelector(".ta-track-dot");
          if (!v || !d) return null;
          return (
            v.getBoundingClientRect().bottom - d.getBoundingClientRect().top
          );
        })
        .filter((x) => x != null && x > 0.5),
    );
    expect(overlaps).toEqual([]);
  });

  test("指摘8: 固定フッターの買い目は長くても点数まで見える", async ({
    page,
  }) => {
    await open(page);
    await lensTab(page, "買い目").click();
    for (const b of [1, 2]) await candidate(page, b, 1).click();
    for (const b of [1, 2, 3, 4]) await candidate(page, b, 2).click();
    for (const b of [1, 2, 3, 4, 5, 6]) await candidate(page, b, 3).click();
    const b = footer(page).locator("b").first();
    await expect(b).toContainText("点）");
    const clipped = await b.evaluate(
      (el) => el.scrollWidth > el.clientWidth + 1,
    );
    expect(clipped).toBe(false);
  });

  test("F08: 下へスクロールしても、レンズは共通のヘッダーの下に止まり隠れない", async ({
    page,
  }) => {
    await open(page);
    // 例のレースはページが短く、レンズが上端に届くまで縮められないので、下に余白を足して伸ばす
    await page.evaluate(() => {
      const pad = document.createElement("div");
      pad.style.height = "2000px";
      document.querySelector(".ta-page").append(pad);
    });
    await page.mouse.wheel(0, 1200);
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(800);
    const gap = await page.evaluate(() => {
      const header = document.querySelector(".app-header");
      const lens = document.querySelector(".ta-lens");
      return (
        lens.getBoundingClientRect().top - header.getBoundingClientRect().bottom
      );
    });
    expect(gap).toBeGreaterThanOrEqual(-1);
  });
});

/**
 * PR4（レンズの要約・図の印・深掘り）。値は承認モック v7 と v16 の固定データに一致すること:
 *   軸の要約は準優勝戦に絞った 65/119（D-37）、展開の手がかりは2コース凹み 13%（65/501）、
 *   深掘りの今節の平均着順点は v16 と同じ 8.57＝60点÷7走（今日の走は入れない。D-29）
 */
test.describe("思考アシスト: レンズの要約と深掘り（PR4）", () => {
  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page);
  });

  test("軸: 1号艇の1着は準優勝戦に絞った 54.6%（65/119レース）", async ({
    page,
  }) => {
    await open(page);
    await expect(page.getByText("65/119レース")).toBeVisible();
    await expect(page.getByText("54.6%").first()).toBeVisible();
  });

  test("展開: 手がかりの印が2号艇、攻め手が3号艇に付き、点の値を押すと6艇比較になる", async ({
    page,
  }) => {
    await open(page);
    await lensTab(page, "展開").click();
    await expect(page.getByText("本番でこの形になるのは")).toBeVisible();
    // 割合は図の上の結論に出し、札には入れない（spec D-47 (2)）
    await expect(
      page.getByText(/^★平均STの手がかり（2コース凹み） ›$/),
    ).toBeVisible();
    await expect(
      // PR5 で印は押せるボタン（セオリーカード）にした。名前は「{印}（{n}号艇）の過去レースの傾向」
      page.getByRole("button", {
        name: "2コース凹みなら攻め手（3号艇）の過去レースの傾向",
      }),
    ).toBeVisible();
    await page
      .getByRole("button", {
        name: /^平均ST .*、展示ST（本番のスタートとは別）を6艇で比べる$/,
      })
      .first()
      .click();
    await expect(
      page.getByRole("button", {
        name: /平均ST（このコース・枠なり・直近30走）に戻す/,
      }),
    ).toBeVisible();
  });

  test("深掘り: 今節の平均は 8.57＝60点÷7走、今日の走は点に入れない", async ({
    page,
  }) => {
    await open(page);
    await page.getByRole("button", { name: /^1号艇\s/ }).click();
    const toggle = page.getByRole("button", { name: "1走ずつの表" });
    await expect(toggle).toBeVisible({ timeout: 30000 });
    await toggle.click();
    await expect(page.getByRole("table", { name: /今節の各走/ })).toBeVisible();
    await expect(page.getByText("平均 8.57＝60点÷7走")).toBeVisible();
    await expect(
      page.getByRole("table", { name: /今節より前の5走/ }),
    ).toBeVisible();
    await page.getByRole("button", { name: "閉じる", exact: true }).click();
    await expect(
      page.getByRole("region", { name: "1号艇の詳しい情報" }),
    ).toHaveCount(0);
  });
});

/** PR4 の /code-review 指摘の再現テスト */
test.describe("思考アシスト: PR4 の /code-review 指摘", () => {
  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page);
  });

  test("指摘1: 選手の登録番号が無い艇の深掘りは「読み込み中」に残らない", async ({
    page,
  }) => {
    await page.route("**/api/predictions/**", async (route) => {
      const res = await fetchRecorded(route);
      const body = await res.json();
      for (const r of body.races ?? [])
        if (r.raceId === RACE_ID)
          for (const e of r.entries ?? []) if (e.number === 1) e.racerId = null;
      await route.fulfill(res.fulfillOptions({ json: body }));
    });
    // 出走表は軽量版→完全版の2回取る。完全版が届く前にテストを終えると、取得中の route が閉じたページで落ちる
    const full = page.waitForResponse(
      (r) =>
        r.url().includes("/api/predictions/") && !r.url().includes("light"),
      { timeout: 60000 },
    );
    await open(page);
    await full;
    await page.getByRole("button", { name: /^1号艇\s/ }).click();
    const region = page.getByRole("region", { name: "1号艇の詳しい情報" });
    await expect(region).toBeVisible();
    await expect(
      region.getByText("表示できるデータがありません").first(),
    ).toBeVisible();
    await expect(region.getByText("読み込み中…")).toHaveCount(0);
  });

  test("指摘2: 欠場があるレースでも、機力レンズのチルトの印は出す（v16 の部分だけ出さない）", async ({
    page,
  }) => {
    await routeExhibition(page, (rows) =>
      rows.map((r) => (r.boat_number === 4 ? { ...r, is_absent: true } : r)),
    );
    await open(page);
    await lensTab(page, "機力").click();
    await expect(
      page
        .getByRole("button", {
          name: /^チルト-0\.5（\d号艇）の過去レースの傾向$/,
        })
        .first(),
    ).toBeVisible();
  });
});

/** PR4 の mock-diff-checker の差分（承認モック v7 にそろえた）の再現テスト */
test.describe("思考アシスト: PR4 の承認モックとの差分", () => {
  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page);
  });

  test("今節の各走は新しい順、見出しは1つ（今節の各走（徳山））", async ({
    page,
  }) => {
    await open(page);
    await page.getByRole("button", { name: /^1号艇\s/ }).click();
    const toggle = page.getByRole("button", { name: "1走ずつの表" });
    await expect(toggle).toBeVisible({ timeout: 30000 });
    await toggle.click();
    const table = page.getByRole("table", { name: "今節の各走（徳山）" });
    await expect(table).toBeVisible();
    const days = await table.locator("tbody tr td:first-child").allInnerTexts();
    const dated = days.filter((d) => /^\d+\/\d+$/.test(d));
    expect(dated[0]).toBe("10/5");
    expect(dated[dated.length - 1]).toBe("10/2");
  });

  test("類似レースの決まり手は割合を1回だけ書く（名前の横に小数の割合を出さない）", async ({
    page,
  }) => {
    await open(page);
    await lensTab(page, "展開").click();
    await expect(page.getByText("逃げ 32件", { exact: true })).toBeVisible();
    await expect(page.getByText("50.8%")).toHaveCount(0);
  });
});

/** PR4 のファン評価 1周目の指摘（P1・P2）の再現テスト */
test.describe("思考アシスト: PR4 のファン評価 1周目", () => {
  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page);
  });

  const openDeep = async (page, boat) => {
    await page
      .getByRole("button", { name: new RegExp(`^${boat}号艇\\s`) })
      .click();
    return page.getByRole("region", { name: `${boat}号艇の詳しい情報` });
  };

  test("指摘1: 展開の進入の割合に、集めた範囲（準優勝戦の日は予選も含む）と件数を書く", async ({
    page,
  }) => {
    await open(page);
    await lensTab(page, "展開").click();
    await expect(
      page.getByText(
        /^全国・級の並びが同じ（予選も含む） 2,463件・進入が分かったレース$/,
      ),
    ).toBeVisible();
  });

  test("展示の進入が無いうちは、コースの行の名前の2行目に「艇番どおりに入る想定」と書き、札にしない（オーナー 2026-11-25）", async ({
    page,
  }) => {
    // 整備の問い合わせ（展示の進入を含む）を空にして、展示前の状態にする
    await page.route("**/rest/v1/exhibition_data*", (route) =>
      route.request().url().includes("exhibition_course")
        ? route.fulfill({ json: [] })
        : route.fallback(),
    );
    await open(page);
    const region = await openDeep(page, 3);
    const courseName = region.locator("dt", { hasText: "3コースで走ったとき" });
    await expect(courseName.locator(".ta-kv-sub")).toHaveText(
      "艇番どおりに入る想定",
      { timeout: 30000 },
    );
    // 期間・範囲の札に読めた「枠なりの想定」の札は出さない
    await expect(region.getByText("枠なりの想定")).toHaveCount(0);
  });

  test("指摘2: 勝ち決まり手の期間（直近90日）は「?」の中の期間の1行に書く（R-206、オーナー 12/10）", async ({
    page,
  }) => {
    await open(page);
    const region = await openDeep(page, 1);
    const tq = region.getByRole("button", { name: "勝ち決まり手とは" });
    await expect(tq).toBeVisible({ timeout: 30000 });
    // 値の行には期間の札を出さない（plan.md §14: 期間は「?」の中の1行だけ）
    await expect(region.getByText("直近90日", { exact: true })).toHaveCount(0);
    await tq.click();
    await expect(
      page.getByRole("dialog", { name: "勝ち決まり手" }).getByText("期間: 直近90日", { exact: true }),
    ).toBeVisible();
  });

  test("指摘3: 会場に絞った艇（2号艇）の説明文は「徳山・級の並びが同じ」", async ({
    page,
  }) => {
    await open(page);
    const region = await openDeep(page, 2);
    // 説明文は「全部の材料」の中（2026-10-09 ユーザー決定 A）
    await region.getByRole("button", { name: /^全部の材料（2号艇）/ }).click();
    await expect(
      region.getByText(/^徳山・級の並びが同じ: 2号艇は A2/),
    ).toBeVisible();
  });

  test("指摘4: v16 の展示後の段が無いときは、展示タイムの札を「—」で出さない", async ({
    page,
  }) => {
    await open(page);
    const region = await openDeep(page, 1);
    await expect(
      // 項目名の横に用語の「?」（PR5）が付くので、項目名（dt）を役割で探す
      region.getByRole("term").filter({ hasText: "全国勝率" }).first(),
    ).toBeVisible();
    await expect(
      region.locator(".ta-chip").getByText("展示タイム"),
    ).toHaveCount(0);
  });

  test("指摘5: v16 の保存が無いレースは、今節の平均を走から出し、平均ST を「記録なし」と書かない", async ({
    page,
  }) => {
    await page.route("**/api/analogy/facts/**", (route) =>
      route.fulfill({
        json: { status: "not_saved", today: null, facts: null },
      }),
    );
    await open(page);
    const region = await openDeep(page, 1);
    await expect(region.getByText("8.57", { exact: true })).toBeVisible({
      timeout: 30000,
    });
    await expect(region.getByText("記録なし")).toHaveCount(0);
  });

  test("指摘6: 押せない「過去の1着」はボタンの見た目（指の形）にしない", async ({
    page,
  }) => {
    await open(page);
    await lensTab(page, "買い目").click();
    const past = page.getByText(/^過去の1着/).first();
    await expect(past).toBeVisible();
    expect(await past.evaluate((el) => getComputedStyle(el).cursor)).not.toBe(
      "pointer",
    );
  });

  test("指摘7: 展示ST の F（5号艇 F.01）は .00 より左の端に置く", async ({
    page,
  }) => {
    await open(page);
    await lensTab(page, "展開").click();
    // 展示ST は点の値を押した6艇比較（spec D-47 (1)）
    await page
      .getByRole("button", { name: /^平均ST .*、展示ST/ })
      .first()
      .click();
    await expect(
      page.getByText("展示ST（本番のスタートとは別）を6艇で比べる"),
    ).toBeVisible();
    const left = await page.evaluate(
      () =>
        document.querySelectorAll(".ta-lane")[4].querySelector(".ta-track-dot")
          ?.style.left,
    );
    expect(left).toBe("0%");
    // F は赤い枠の点（BOA-801 2。/code-review 指摘: 6艇比較へ移ったときに外れていた）
    await expect(
      page.locator(".ta-lane").nth(4).locator(".ta-track-dot-f"),
    ).toHaveCount(1);
  });
});

/** PR4 の 271 の指摘の型の点検と UI/UX デザイナーのレビューの再現テスト */
test.describe("思考アシスト: PR4 のデザイナーのレビューと 271 の指摘の型", () => {
  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page);
  });

  test("P1-1: 375px で艇の丸を押すと、深掘りの上端が画面の中に入る", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page);
    await page.getByRole("button", { name: /^1号艇\s/ }).click();
    const region = page.getByRole("region", { name: "1号艇の詳しい情報" });
    await expect
      .poll(async () => (await region.boundingBox())?.y ?? 9999)
      .toBeLessThan(700);
  });

  test("P1-2・単位: 手がかりの割合に範囲と件数、コースの1着に「走」", async ({
    page,
  }) => {
    await open(page);
    await lensTab(page, "展開").click();
    await expect(
      page.getByText(
        /^全国・級の並びが同じ（予選も含む） 2,457件・平均STがそろったレース$/,
      ),
    ).toBeVisible();
    await lensTab(page, "軸").click();
    await page.getByRole("button", { name: /^1号艇\s/ }).click();
    await expect(page.getByText("1着 17/38走")).toBeVisible({ timeout: 30000 });
  });

  test("P1-3: 上の枠と数字が違う理由（返還を含むか）を畳まずに出す", async ({
    page,
  }) => {
    await open(page);
    await expect(
      page.getByText(/ここは返還のあったレースも含める（119件・54\.6%）/),
    ).toBeVisible();
  });

  test("P2-8: 機力の要約の最初に結論の1行", async ({ page }) => {
    await open(page);
    await lensTab(page, "機力").click();
    await expect(
      page.getByText(
        // BOA-808 2 でオリジナル展示の一番も結論に入れた。モーター2連率（公式）は金を外したので一番に入れない（M 規則2、オーナー 12/7）
        "展示タイムは4号艇（6.83秒）、一周・まわり足は1号艇（37.31秒・11.49秒）が一番",
      ),
    ).toBeVisible();
  });

  test("P2-5: 深掘りの値・札・1走ずつの表のボタンは 44px 以上押せる", async ({
    page,
  }) => {
    await open(page);
    await page.getByRole("button", { name: /^1号艇\s/ }).click();
    const toggle = page.getByRole("button", { name: "1走ずつの表" });
    await expect(toggle).toBeVisible({ timeout: 30000 });
    const sizes = await page.evaluate(() =>
      [".ta-kv-btn", ".ta-linkish", ".ta-feat-item .ta-tag"].map((sel) => {
        const el = document.querySelector(sel);
        const a = getComputedStyle(el, "::after");
        return [sel, parseFloat(a.width), parseFloat(a.height)];
      }),
    );
    for (const [sel, w, h] of sizes) {
      expect(w, sel).toBeGreaterThanOrEqual(44);
      expect(h, sel).toBeGreaterThanOrEqual(44);
    }
  });
});

/** 2026-10-09 ユーザー決定 A（深掘りの並び）・B（同じ数字を1回だけ）の再現テスト */
test.describe("思考アシスト: ユーザー決定 A・B（2026-10-09）", () => {
  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page);
  });

  test("A: 深掘りの先頭に今日6艇で一番上か一番下の材料（6艇中の順位・件数・差つきの札）が最大3件、値の一覧はその下、残りは「全部の材料」で開く", async ({
    page,
  }) => {
    await open(page);
    await page.getByRole("button", { name: /^1号艇\s/ }).click();
    const region = page.getByRole("region", { name: "1号艇の詳しい情報" });
    const head = region.getByRole("heading", { name: "差がつく材料（1号艇）" });
    await expect(head).toBeVisible();
    const top = region.locator(".ta-deep-facts").first().locator(".ta-chip");
    const n = await top.count();
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThanOrEqual(3);
    await expect(
      top.filter({ hasText: /艇中.+位.*件中 .*%（全体 .*%）.*差 [+−]/ }),
    ).toHaveCount(n);
    // 先頭の材料は値の一覧（dl）より前（開くと下へ送るので座標ではなく DOM の順で比べる）
    const before = await region.evaluate((el) => {
      const h = el.querySelector("h4");
      const dl = el.querySelector("dl");
      return Boolean(
        h.compareDocumentPosition(dl) & Node.DOCUMENT_POSITION_FOLLOWING,
      );
    });
    expect(before).toBe(true);
    const all = region.getByRole("button", { name: /^全部の材料（1号艇）/ });
    await expect(all).toHaveAttribute("aria-expanded", "false");
    await all.click();
    await expect(all).toHaveAttribute("aria-expanded", "true");
    await expect(region.locator(".ta-chip").nth(n)).toBeVisible();
  });

  test("B: 軸の大きい数字（54.6%）は1回だけ、件数の札を横に、比べる相手は会場の全レースの棒", async ({
    page,
  }) => {
    await open(page);
    const sum = page.locator(".ta-sum");
    await expect(sum.getByText("54.6%", { exact: true })).toHaveCount(1);
    await expect(
      sum
        .getByText("全国・級の並びが同じ準優勝戦（1号艇がB1） 119件", {
          exact: true,
        })
        .first(),
    ).toBeVisible();
    await expect(sum.getByText(/^徳山の全レース 17,552件/)).toBeVisible();
  });

  test("B: 展開の「当てはまるとき」の棒は出さず、比べる相手（当てはまらないとき）の棒だけ", async ({
    page,
  }) => {
    await open(page);
    await lensTab(page, "展開").click();
    await expect(page.getByText(/当てはまるとき、本番が/)).toHaveCount(0);
    await expect(page.getByText(/^当てはまらないとき/)).toBeVisible();
  });
});

test.describe("思考アシスト: PR5 のシート・ガイド（デザイナーのレビュー）", () => {
  test.use({ viewport: { width: 375, height: 812 } });
  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page, { preview: true });
  });

  /** その要素の真ん中を押したときに、その要素（か中の要素）に当たるか */
  // 固定のレンズ・フッターに隠れないよう画面の中央へ送ってから測る。外れたときは何に当たったかを返す
  const hitsItself = (loc) =>
    loc.evaluate((el) => {
      el.scrollIntoView({ block: "center" });
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(
        r.left + r.width / 2,
        r.top + r.height / 2,
      );
      return el === top || el.contains(top)
        ? true
        : `${el.getAttribute("aria-label")} → ${top?.className} ${top?.getAttribute?.("aria-label") ?? top?.textContent?.slice(0, 30)}`;
    });

  test("P1-1: ガイドの上の吹き出しはサイトのヘッダーの下に出る", async ({
    page,
  }) => {
    await open(page);
    await page.getByRole("button", { name: "ガイド", exact: true }).click();
    await page.getByRole("button", { name: "次へ" }).click();
    const q = page.getByText("1号艇は逃げられそう？");
    await expect(q).toBeVisible();
    expect(await hitsItself(q)).toBe(true);
  });

  test("P1-2: 展開の図の印の押せる範囲が、隣の艇の ST の数字を覆わない", async ({
    page,
  }) => {
    await open(page);
    await lensTab(page, "展開").click();
    await expect(
      page.getByText(/^★平均STの手がかり（2コース凹み） ›$/),
    ).toBeVisible();
    const values = page.getByRole("button", {
      name: /^平均ST .*、展示ST（本番のスタートとは別）を6艇で比べる$/,
    });
    const n = await values.count();
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i++)
      expect(await hitsItself(values.nth(i))).toBe(true);
  });

  test("P2-3: セオリーカードを開く札は札の枠を保つ", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: /^1号艇\s/ }).click();
    const chip = page
      .getByRole("button", { name: "1号艇のモーター2連率の過去レースの傾向" })
      .first();
    await expect(chip).toBeVisible();
    const border = await chip.evaluate(
      (el) => getComputedStyle(el).borderTopWidth,
    );
    expect(border).not.toBe("0px");
  });

  test("P2-4: 機力の表の下の札は、押すとその札自身に当たる（下の札の範囲に取られない）", async ({
    page,
  }) => {
    await open(page);
    await lensTab(page, "機力").click();
    const x1 = page.getByRole("button", {
      name: "1号艇は展示が速く出やすいの過去レースの傾向",
    });
    await expect(x1).toBeVisible();
    await x1.scrollIntoViewIfNeeded();
    expect(await hitsItself(x1)).toBe(true);
  });

  test("ファン評価 指摘1: 会場の型は cluster ではなく、1号艇の1着を全国の全レースと比べて書く", async ({
    page,
  }) => {
    await page.route("**/rest/v1/venue_technique_period_stats*", (route) =>
      route.fulfill({ json: [] }),
    );
    await open(page);
    await page.getByRole("button", { name: "徳山の特徴" }).click();
    const sheet = page.getByRole("dialog", { name: "徳山の特徴" });
    // 判定語（高め・低め・差ははっきりしない）は出さず「1着 51%（全国 47%）」の形（plan.md §14、G1 束5b）
    await expect(sheet.getByText(/^1着 \d+%（全国 \d+%）$/)).toBeVisible();
    await expect(sheet.getByText(/高め|低め|差ははっきりしない/)).toHaveCount(0);
    await expect(sheet.getByText("イン（1号艇）が強い会場")).toHaveCount(0);
  });

  test("ファン評価 指摘4: 375px で機力の展示の表がはみ出さない", async ({
    page,
  }) => {
    await open(page);
    await lensTab(page, "機力").click();
    const scroll = page.locator(".ta-table-ex").locator("xpath=..");
    await expect(scroll).toBeVisible();
    const [sw, cw] = await scroll.evaluate((el) => [
      el.scrollWidth,
      el.clientWidth,
    ]);
    expect(sw).toBeLessThanOrEqual(cw);
  });
});

test.describe("思考アシスト: 上部の切り替え（PR6、承認モック pr6-switch）", () => {
  test.use({ viewport: { width: 375, height: 812 } });
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-10-20T12:00:00+09:00"));
    await routeThinkingAssistV16(page, { preview: true });
  });
  const group = (page) => page.getByRole("group", { name: "表示" });

  test("レース詳細ではサイトのヘッダーの直下・パンくずの上に出し、説明の1行と「新」の札を出す", async ({
    page,
  }) => {
    await page.goto(`/race/${RACE_ID}`);
    await expect(group(page)).toBeVisible();
    const [swTop, crumbTop] = await Promise.all([
      group(page).evaluate((el) => el.getBoundingClientRect().top),
      page
        .getByRole("navigation", { name: /パンくず|breadcrumb/i })
        .first()
        .evaluate((el) => el.getBoundingClientRect().top),
    ]);
    expect(swTop).toBeLessThan(crumbTop);
    await expect(
      // 補足の文言は BOA-832 で変えた
      page.getByText("迷わず読める順に、データとセオリーを並べました"),
    ).toBeVisible();
    await expect(group(page).getByText("新", { exact: true })).toBeVisible();
  });

  test("思考アシストでは同じ位置に出し、説明の1行と「新」の札は出さない", async ({
    page,
  }) => {
    await open(page);
    await expect(group(page)).toBeVisible();
    await expect(
      group(page).getByRole("button", { name: /思考アシスト/ }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      // 補足の文言は BOA-832 で変えた
      page.getByText("迷わず読める順に、データとセオリーを並べました"),
    ).toHaveCount(0);
    await expect(group(page).getByText("新", { exact: true })).toHaveCount(0);
  });

  test("一度選んだ端末では「新」の札を出さない。履歴は置き換え（戻るで切り替え前に戻らない）", async ({
    page,
  }) => {
    await page.goto("/");
    await page.goto(`/race/${RACE_ID}`);
    await group(page)
      .getByRole("button", { name: /思考アシスト/ })
      .click();
    await expect(page).toHaveURL(/\/assist$/);
    await page.goBack();
    await expect(page).not.toHaveURL(new RegExp(`/race/${RACE_ID}$`));
    await page.evaluate(() =>
      localStorage.setItem("boatai-user:race-view", "race"),
    );
    await page.goto(`/race/${RACE_ID}`);
    await expect(group(page)).toBeVisible();
    await expect(group(page).getByText("新", { exact: true })).toHaveCount(0);
  });

  test("375px で横にはみ出さず、ボタンは高さ44px以上", async ({ page }) => {
    await page.goto(`/race/${RACE_ID}`);
    await expect(group(page)).toBeVisible();
    const sizes = await group(page)
      .getByRole("button")
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(44);
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(over).toBeLessThanOrEqual(0);
  });
});

test.describe("思考アシスト: ガイドと Cookie の同意バナー（PR5 マージ後の本番確認）", () => {
  test.use({ viewport: { width: 375, height: 812 }, cookieConsent: null });
  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page, { preview: true });
  });

  test("同意バナーが出ている間も、ガイド①の「次へ」を押せる", async ({
    page,
  }) => {
    await open(page);
    await expect(page.locator(".cookie-consent")).toBeVisible();
    await page.getByRole("button", { name: "ガイド", exact: true }).click();
    await page.getByRole("button", { name: "次へ" }).click({ timeout: 5000 });
    await expect(page.getByText("1号艇は逃げられそう？")).toBeVisible();
  });
  test("同意バナーが出ている間も、固定フッターの「マークシートを開く」を押せる", async ({
    page,
  }) => {
    await open(page);
    await expect(page.locator(".cookie-consent")).toBeVisible();
    await page
      .getByRole("button", { name: "マークシートを開く" })
      .click({ timeout: 5000 });
    await expect(
      page.getByRole("dialog", { name: "マークシート" }),
    ).toBeVisible();
  });
});

test.describe("思考アシスト: BOA-808（PR4 のファン評価2周目の P2）", () => {
  test.use({ viewport: { width: 375, height: 812 } });
  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page);
  });

  test("1: 図の値を押すと6艇比較になり、深掘りは開かず図の見出しが画面に残る", async ({
    page,
  }) => {
    await open(page);
    await page
      .getByRole("button", { name: "平均ST（直近30走） 0.132、6艇で比べる" })
      .click();
    await expect(page.getByRole("button", { name: /図を戻す/ })).toBeVisible();
    await expect(page.locator(".ta-deep")).toHaveCount(0);
    await expect(page.locator(".ta-board-title")).toBeInViewport();
  });

  test("1: 深掘りの中の値を押すと、深掘りは開いたまま図の見出しまで戻る", async ({
    page,
  }) => {
    await open(page);
    await page.getByRole("button", { name: /^1号艇\s/ }).click();
    const deep = page.locator(".ta-deep");
    await expect(deep).toBeVisible();
    await deep
      .getByRole("button", { name: /、6艇で比べる$/ })
      .first()
      .click();
    await expect(page.getByRole("button", { name: /図を戻す/ })).toBeVisible();
    await expect(deep).toBeVisible();
    await expect(page.locator(".ta-board-title")).toBeInViewport();
  });
});

test.describe("思考アシスト: BOA-809（PR5 のレビューの P3）", () => {
  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page);
  });

  for (const width of [375, 768, 1440]) {
    test(`ヘッダーの押せる範囲（44px）が重ならない（${width}px）`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page);
      // 風と潮の「傾向 ›」が並んでから測る（届く前は行が折り返さない）
      await expect(
        page.getByRole("button", { name: /^今日の風.*の過去レースの傾向$/ }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "潮の傾向の過去レースの傾向" }),
      ).toBeVisible();
      const over = await page.evaluate(() => {
        const hits = [...document.querySelectorAll(".ta-header button")].map(
          (el) => {
            const b = el.getBoundingClientRect();
            const w = Math.max(b.width, 44);
            const h = Math.max(b.height, 44);
            const cx = b.x + b.width / 2;
            const cy = b.y + b.height / 2;
            return {
              name: el.getAttribute("aria-label") || el.textContent,
              x1: cx - w / 2,
              x2: cx + w / 2,
              y1: cy - h / 2,
              y2: cy + h / 2,
            };
          },
        );
        const out = [];
        hits.forEach((a, i) =>
          hits.slice(i + 1).forEach((b) => {
            const ox = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
            const oy = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
            if (ox > 0.5 && oy > 0.5) out.push(`${a.name} × ${b.name}`);
          }),
        );
        return out;
      });
      expect(over).toEqual([]);
    });
  }

  test("ガイド①の光らせた枠は、堅い？荒れる？の見出しの字にかからない", async ({
    page,
  }) => {
    await open(page);
    await page.getByRole("button", { name: "ガイド", exact: true }).click();
    const lit = page.locator(".ta-rough.ta-guide-lit");
    await expect(lit).toBeVisible();
    const gap = await lit.evaluate((el) => {
      const s = getComputedStyle(el);
      const inner = parseFloat(s.paddingLeft) + parseFloat(s.outlineOffset);
      return inner - parseFloat(s.outlineWidth);
    });
    // 枠の内側の端が見出しの左端（余白0）より外にある
    expect(gap).toBeGreaterThanOrEqual(0);
  });
});

test.describe("思考アシスト: BOA-808（言葉と出し分け）", () => {
  test("2: 機力の結論にオリジナル展示の一番も入る", async ({ page }) => {
    await routeThinkingAssistV16(page);
    await open(page);
    await lensTab(page, "機力").click();
    await expect(
      page.getByText(
        "展示タイムは4号艇（6.83秒）、一周・まわり足は1号艇（37.31秒・11.49秒）が一番",
      ),
    ).toBeVisible();
  });

  test("6: 進入の過去レースの傾向が無いとき、0件の札と棒を出さない", async ({
    page,
  }) => {
    // v16 の保存が無いレースと同じく、進入の型ごとの値が無い
    await routeThinkingAssistV16(page, {
      overrides: {
        scenario: (body) => ({
          ...body,
          scenario: { ...body.scenario, cells: {} },
        }),
      },
    });
    await open(page);
    await lensTab(page, "展開").click();
    await expect(page.getByText(/^✓ 今日の展示は/)).toBeVisible();
    await expect(
      page.getByText("このレースは過去レースの傾向がまだ無い"),
    ).toBeVisible();
    await expect(page.getByText(/ 0件$/)).toHaveCount(0);
  });

  test("P3: 類似レースでよく出た3連単のオッズ・人気の時点を書く（終わったレースは「今日」と書かない）", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page);
    await open(page);
    await lensTab(page, "買い目").click();
    await expect(
      page.getByText(
        /^件数は類似レース\d+件のうち。オッズ・人気はこのレースの\d{1,2}:\d{2}時点で、確定オッズではない$/,
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("cell", { name: /^\d+(\.\d+)?倍$/ }).first(),
    ).toBeVisible();
  });
});

test.describe("思考アシスト: BOA-808・809（2026-10-10 ユーザー決定）", () => {
  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page);
  });

  test("808 5: 買い目の横軸に「良い」の札を出さない（人気／人気薄だけ）", async ({
    page,
  }) => {
    await open(page);
    await lensTab(page, "買い目").click();
    const axis = page.locator(".ta-board-axis");
    await expect(axis).toContainText("人気薄");
    await expect(axis.locator(".ta-good")).toHaveCount(0);
  });

  test("809: 艇ごとに件数が違う範囲の札に、その艇の艇番と級を書く", async ({
    page,
  }) => {
    await open(page);
    await page.getByRole("button", { name: /^3号艇\s/ }).click();
    await expect(
      page
        .locator(".ta-deep")
        .getByText(/^全国・級の並びが同じ.*（3号艇がA1） [\d,]+件$/)
        .first(),
    ).toBeVisible({ timeout: 30000 });
  });
});

test.describe("思考アシスト: 風向を本当の方位で出す（BOA-819）", () => {
  test("徳山10R の DB「北西」は、公式の直前情報の図と同じ「北」と出す", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page);
    await open(page);
    const header = page.locator(".ta-header");
    await expect(header.getByText(/^風 北 /)).toBeVisible();
    await expect(header.getByText(/^風 北西/)).toHaveCount(0);
  });
});

test.describe("思考アシスト: 風のカードの追い風・向かい風（BOA-809）", () => {
  test("徳山10R（北4m）は向かい風。向かい風が強いのカードに「今日はこちら」", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page);
    await open(page);
    await page
      .getByRole("button", { name: /^今日の風.*の過去レースの傾向$/ })
      .click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByText("今日は北4m・向かい風")).toBeVisible();
    await expect(
      sheet.getByRole("button", {
        name: /^向かい風が強い（向かい風4m以上）・今日はこちら/,
      }),
    ).toBeVisible();
    await expect(
      sheet.getByRole("button", { name: /^追い風が強い（追い風4m以上） ›$/ }),
    ).toBeVisible();
    await expect(
      sheet.getByText("表は追い風・向かい風が混ざった値"),
    ).toBeVisible();
  });
});

test.describe("思考アシスト: 平均ST の期間と「このコース」（BOA-815）", () => {
  test("展開レンズ（展示前）は「このコース｜直近30走」を切り替え、横軸の名前と点の値が替わる", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page);
    await open(page);
    await page.getByRole("button", { name: "展示前", exact: true }).click();
    await lensTab(page, "展開").click();
    const group = page.getByRole("group", { name: "使う平均ST" });
    await expect(
      group.getByRole("button", { name: "このコース" }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByText("平均ST（このコース・枠なり・直近30走） 左ほど早い"),
    ).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: "平均ST（このコース・枠なり・直近30走） 0.148、6艇で比べる",
      }),
    ).toBeVisible();
    await group.getByRole("button", { name: "直近30走" }).click();
    await expect(page.getByText("平均ST（直近30走） 左ほど早い")).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: "平均ST（直近30走） 0.132、6艇で比べる",
      }),
    ).toBeVisible();
    // 展示の後も横軸は平均ST のまま、切り替えも残す（spec D-47 (1)）
    await page.getByRole("button", { name: "展示後", exact: true }).click();
    await expect(page.getByRole("group", { name: "使う平均ST" })).toHaveCount(
      1,
    );
    await expect(page.getByText("平均ST（直近30走） 左ほど早い")).toBeVisible();
  });

  test("深掘りの平均ST は期間つきの名前、このコースは走数つき", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page);
    await open(page);
    await page.getByRole("button", { name: /^1号艇\s/ }).click();
    const deep = page.locator(".ta-deep");
    await expect(
      deep.getByText("平均ST（直近30走）", { exact: true }),
    ).toBeVisible();
    await expect(deep.getByText("このコース（枠なり） .148（30走）")).toBeVisible();
  });

  test("808 6: v16 の保存が無いレースは、軸レンズに平均ST を出せない理由を書く", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page, {
      overrides: { facts: () => ({ status: "not_saved" }) },
    });
    await open(page);
    await expect(
      page.getByText(
        "このレースは平均ST（直近30走）を出せない（前日までの値がまだ無い）",
      ),
    ).toBeVisible();
  });
});

test.describe("思考アシスト: BOA-801（見せ方の残り）", () => {
  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page);
  });

  test("2: 展示ST の F は赤い枠の印と「F .01（フライング）」", async ({
    page,
  }) => {
    await open(page);
    await lensTab(page, "展開").click();
    // 展示ST は図から6艇比較へ移した（spec D-47 (1)）。F の赤い枠はそこで出す
    await page.getByRole("button", { name: "展示STを6艇で比べる ›" }).click();
    const lane5 = page.locator(".ta-lane").nth(4);
    await expect(lane5.locator(".ta-track-dot-f")).toHaveCount(1);
    await expect(lane5.getByText("F.01")).toBeVisible();
    await expect(page.locator(".ta-track-dot-f")).toHaveCount(1);
  });

  // 2026-11-29 オーナー決定: ぶれ幅の帯を外したので、凡例は「棒を押すと件数とぶれ幅が開く」に替えた。
  // 試験の名前は guard-weakening が名前で照らすので元のまま
  test("4: 堅い？荒れる？の材料にぶれ幅の凡例と全国の値", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "堅い？荒れる？の材料" }).click();
    const sheet = page.getByRole("dialog");
    await expect(
      sheet.getByText(/棒を押すと件数とぶれ幅（件数が少ないほど広い）が開く/),
    ).toBeVisible();
    await expect(sheet.locator(".ta-bar-ci")).toHaveCount(0);
    await expect(sheet.getByText("（全国 55%）").first()).toBeVisible();
    await expect(sheet.getByText("（全国 17%）").first()).toBeVisible();
  });

  test("9: 図の札は「モーター2連率」", async ({ page }) => {
    await open(page);
    await lensTab(page, "機力").click();
    await expect(
      page
        .locator(".ta-board")
        .getByText(/^モーター2連率 \d+\.\d%$/)
        .first(),
    ).toBeVisible();
  });
});

test.describe("思考アシスト: PC 表示（BOA-801 5・BOA-880）", () => {
  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page);
  });

  // 2026-10-15 オーナー決定（BOA-880）: 堅い？荒れる？の枠は列いっぱい、図と右の列は 1:1。以前は枠・図とも 480px
  // BOA-881: 列はレース詳細と同じく画面の中央（1440px で左端 120）。以前は左端 24px
  // 思考アシストの PC 案A 2/2（オーナー 2026-12-09）: 1440px は中身の幅がレース詳細と同じ 1360px（左端 40px）、本文 1016px＋右の買い目の面。
  // 図は 528px を下回らず、深掘りはその右
  test("1440px: 中身はレース詳細と同じ幅（左端 40px・1360px）、図は左 528px・深掘りは右に並ぶ。堅い？荒れる？は本文の列いっぱい", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);
    const box = (sel) => page.locator(sel).first().boundingBox();
    const main = await box(".ta-page");
    expect(Math.round(main.x)).toBe(40);
    expect(Math.round(main.width)).toBe(1360);
    const body = await box(".ta-pc__main");
    expect(Math.round(body.width)).toBe(1016);
    const rough = await box(".ta-rough");
    expect(rough.width).toBeGreaterThan(body.width - 40);
    await page.getByRole("button", { name: /^1号艇\s/ }).click();
    await expect(page.locator(".ta-deep")).toBeVisible();
    const fig = await box(".ta-split-fig");
    const side = await box(".ta-split-side");
    expect(Math.round(fig.width)).toBe(528);
    // 横に並ぶ（右の列は図の右）
    expect(side.x).toBeGreaterThan(fig.x + fig.width);
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(over).toBeLessThanOrEqual(0);
  });

  test("375px は今のまま1列（図の下に深掘り）", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page);
    await page.getByRole("button", { name: /^1号艇\s/ }).click();
    await expect(page.locator(".ta-deep")).toBeVisible();
    // 深掘りはなめらかに送るので縦の座標ではなく、同じ1列（左端がそろう・横に並ばない）で見る
    const board = await page.locator(".ta-board").boundingBox();
    const deep = await page.locator(".ta-deep").boundingBox();
    expect(deep.x).toBeLessThan(board.x + board.width / 2);
    expect(deep.width).toBeGreaterThan(300);
    const main = await page.locator(".ta-page").boundingBox();
    expect(Math.round(main.width)).toBe(375);
  });
});

test.describe("思考アシスト: 棒は「長いほど良い」図だけ（BOA-801 3）", () => {
  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page);
  });

  test("軸（全国勝率）は棒、展開・機力・買い目は点だけ", async ({ page }) => {
    await open(page);
    const bars = () => page.locator(".ta-board .ta-track-bar");
    await expect(bars()).toHaveCount(6);
    for (const lens of ["展開", "機力", "買い目"]) {
      await lensTab(page, lens).click();
      await expect(
        page.locator(".ta-board .ta-track-dot").first(),
      ).toBeVisible();
      await expect(bars()).toHaveCount(0);
    }
  });
});

test.describe("思考アシスト: 均等払戻の余り（BOA-801 6、spec FR-8・D-43）", () => {
  test("切り捨てた余りを払戻の少ない組に足し、そう1行で書く", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page);
    await open(page);
    await lensTab(page, "買い目").click();
    await candidate(page, 1, 1).click();
    for (const b of [2, 3, 4]) await candidate(page, b, 2).click();
    for (const b of [2, 3, 4]) await candidate(page, b, 3).click();
    await page
      .getByRole("button", { name: "マークシートを開く", exact: true })
      .click();
    const sheet = page.getByRole("dialog", { name: "マークシート" });
    await expect(sheet.getByText("余りは払戻の少ない組に足した")).toBeVisible();
    await expect(sheet.getByText(/・残り0円・/)).toBeVisible();
  });
});

test.describe("思考アシスト: 図の右端の「+」（BOA-801 7、spec D-43）", () => {
  test("「+」を押すとその行に1着・2着・3着の候補、開くのは1行だけ。選ぶと固定の買い目に入る", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page);
    await open(page);
    const plus = (boat) =>
      page.getByRole("button", {
        name: new RegExp(`^${boat}号艇: .*候補を選ぶ$`),
      });
    await plus(1).click();
    await expect(plus(1)).toHaveAttribute("aria-expanded", "true");
    await expect(candidate(page, 1, 1)).toBeVisible();
    await expect(
      page.getByRole("dialog", { name: "マークシート" }),
    ).toHaveCount(0);
    await plus(2).click();
    await expect(candidate(page, 1, 1)).toHaveCount(0);
    await candidate(page, 2, 1).click();
    await expect(footer(page)).toContainText("2-—-—");
    await expect(plus(2)).toHaveText("1着");
  });
});

test.describe("思考アシスト: BOA-804（PR4 のファン評価の P3）", () => {
  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page);
  });

  test("② 今節の平均着順点に、何を平均したかの一言（7走・60点÷7走）", async ({
    page,
  }) => {
    await open(page);
    await page.getByRole("button", { name: /^1号艇\s/ }).click();
    await expect(
      page
        .locator(".ta-deep")
        .getByText("前日までの今節 7走の平均（60点÷7走。F・失格は0点）"),
    ).toBeVisible({ timeout: 30000 });
  });

  test("③ 全部の材料は、どの艇でも同じ並び", async ({ page }) => {
    await open(page);
    const order = async (boat) => {
      await page
        .getByRole("button", { name: new RegExp(`^${boat}号艇\\s`) })
        .click();
      await page.getByRole("button", { name: /^全部の材料/ }).click();
      const names = await page
        .locator(".ta-deep .ta-fold")
        .last()
        .locator(".ta-chip-name")
        .allTextContents();
      return names.map((s) => s.trim()).filter(Boolean);
    };
    const one = await order(1);
    const three = await order(3);
    expect(one.length).toBeGreaterThan(3);
    expect(three).toEqual(one);
  });
});

test.describe("思考アシスト: 差がつく材料の入口1行（2026-10-11 ユーザー決定 案D）", () => {
  test.use({ viewport: { width: 375, height: 812 } });
  const entry = (page) =>
    page.getByRole("button", {
      name: /^1号艇の(差がつく材料 \d+項目|全部の材料)/,
    });

  test("軸の要約に差がつく材料の箱を出さず、入口1行（項目の数・項目名と6艇中の順位）から1号艇の深掘りを開く。押し直しても閉じない", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.__events = [];
      window.gtag = (...args) => window.__events.push(args);
    });
    await routeThinkingAssistV16(page);
    await open(page);
    const sum = page.locator(".ta-sum");
    await expect(
      sum.getByRole("heading", { name: /^差がつく材料（1号艇）/ }),
    ).toHaveCount(0);
    const btn = entry(page);
    await expect(btn).toHaveText(
      /^1号艇の差がつく材料 3項目当地勝率 記録のある5艇中5位・平均ST（直近30走） 6艇中1位・ほか1項目/,
    );
    const h = await btn.evaluate((el) => el.getBoundingClientRect().height);
    expect(h).toBeGreaterThanOrEqual(44);
    await btn.click();
    const region = page.getByRole("region", { name: "1号艇の詳しい情報" });
    const head = region.getByRole("heading", { name: "差がつく材料（1号艇）" });
    await expect(head).toBeVisible();
    await expect(head).toBeInViewport();
    await expect(
      region.getByRole("button", { name: "差がつく材料とは" }),
    ).toHaveCount(1);
    await btn.click();
    await expect(region).toBeVisible();
    await expect(
      region.getByRole("button", { name: /^全部の材料（1号艇）/ }),
    ).toHaveAttribute("aria-expanded", "false");
    // 入口から開いたのも深掘りを開いたイベントに入れる（押し直しは送らない。docs/design/thinking-assist/events.md）
    const opens = await page.evaluate(() =>
      window.__events.filter(
        (e) => e[0] === "event" && e[1] === "assist_deep_open",
      ),
    );
    expect(opens.map((e) => e[2].assist_boat)).toEqual([1]);
  });

  test("今日6艇で一番上・一番下の項目が無い日は「全部の材料（今日は一番上・一番下の項目なし）」で、押すと深掘りの全部の材料を開いた状態で出す", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page, {
      overrides: {
        facts: (body) => {
          for (const it of Object.values(body.today.items)) it.values[0] = null;
          return body;
        },
      },
    });
    await open(page);
    const btn = entry(page);
    await expect(btn).toHaveText(
      /^1号艇の全部の材料（今日は一番上・一番下の項目なし）/,
    );
    await btn.click();
    const region = page.getByRole("region", { name: "1号艇の詳しい情報" });
    const all = region.getByRole("button", { name: /^全部の材料（1号艇）/ });
    await expect(all).toHaveAttribute("aria-expanded", "true");
    await expect(all).toBeInViewport();
    await expect(
      region.getByRole("heading", { name: "差がつく材料（1号艇）" }),
    ).toHaveCount(0);
  });
});

test.describe("思考アシスト: GA4 のイベント（公開後のフォロー、docs/design/thinking-assist/events.md）", () => {
  test.use({ viewport: { width: 375, height: 812 } });
  test("切り替え・レンズ・深掘り・6艇比較・シート・ガイドを送り、押し直しは送らない", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.__events = [];
      window.gtag = (...args) => window.__events.push(args);
    });
    await routeThinkingAssistV16(page, { preview: true });
    const sent = () =>
      page.evaluate(() =>
        window.__events
          .filter((e) => e[0] === "event" && String(e[1]).startsWith("assist_"))
          .map((e) => [e[1], e[2]]),
      );
    await page.goto(`/race/${RACE_ID}`);
    await page
      .getByRole("group", { name: "表示" })
      .getByRole("button", { name: /思考アシスト/ })
      .click();
    await expect(page.getByRole("tablist", { name: "見方" })).toBeVisible({
      timeout: 20000,
    });
    await lensTab(page, "展開").click();
    await lensTab(page, "展開").click();
    await page.getByRole("button", { name: /^1号艇\s/ }).click();
    await page
      .getByRole("button", { name: /、6艇で比べる$/ })
      .first()
      .click();
    await expect(page.getByRole("button", { name: /図を戻す/ })).toBeVisible();
    await page
      .getByRole("button", { name: "マークシートを開く", exact: true })
      .click();
    const sheet = page.getByRole("dialog", { name: "マークシート" });
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await page.getByRole("button", { name: "ガイド", exact: true }).click();
    await page.getByRole("button", { name: "次へ" }).click();
    await expect
      .poll(async () => (await sent()).length, { timeout: 5000 })
      .toBe(7);
    const events = await sent();
    expect(events.map(([name]) => name)).toEqual([
      "assist_view_switch",
      "assist_lens_select",
      "assist_deep_open",
      "assist_metric_compare",
      "assist_sheet_open",
      "assist_guide_step",
      "assist_guide_step",
    ]);
    expect(events[0][1]).toEqual({
      race_id: RACE_ID,
      assist_view: "assist",
      // どの入口から移ったか（BOA-832）。上部の切り替えは top
      assist_entry: "top",
    });
    expect(events[1][1]).toEqual({ race_id: RACE_ID, assist_lens: "flow" });
    expect(events[2][1]).toEqual({
      race_id: RACE_ID,
      assist_boat: 1,
      assist_lens: "flow",
    });
    expect(Object.keys(events[3][1]).sort()).toEqual([
      "assist_lens",
      "assist_metric",
      "race_id",
    ]);
    expect(events[4][1]).toEqual({
      race_id: RACE_ID,
      assist_sheet: "mark",
      assist_bet_type: "trifecta",
    });
    expect(events.slice(5).map(([, p]) => p.assist_guide_step)).toEqual([1, 2]);
  });
});

test.describe("思考アシスト: 着順の切り替えは買い目だけ、軸は1着だけ（spec D-44・D-46）", () => {
  test.use({ viewport: { width: 375, height: 812 } });
  const seg = (page) => page.getByRole("group", { name: "何着までで見るか" });

  test("軸には着順の切り替えも「1号艇を軸にしたときの2着・3着」も無い。買い目で2着以内を選ぶと過去の2着以内になり、軸・深掘りは1着のまま", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.__events = [];
      window.gtag = (...args) => window.__events.push(args);
    });
    await routeThinkingAssistV16(page);
    await open(page);
    const sum = page.locator(".ta-sum");
    await expect(
      sum.getByRole("heading", { name: /^1号艇が1着になったのは/ }),
    ).toBeVisible();
    await expect(sum.locator(".ta-big-pct")).toHaveText("54.6%");
    await expect(seg(page)).toHaveCount(0);
    await expect(sum).not.toContainText("号艇を軸にしたときの2着");
    await expect(page.locator(".ta-lens-q")).toContainText("誰が1着候補か");

    await lensTab(page, "買い目").click();
    const two = seg(page).getByRole("button", { name: "2着以内" });
    const h = await two.evaluate((el) => el.getBoundingClientRect().height);
    expect(h).toBeGreaterThanOrEqual(44);
    await two.click();
    await expect(page.getByText(/^過去の2着以内＝/)).toBeVisible();
    await expect(page.locator(".ta-board")).toContainText("70%（83/119）");
    // 切り替えはオッズの見出しより上（ファン評価 1周目 指摘4）
    const segY = await seg(page).evaluate(
      (el) => el.getBoundingClientRect().top,
    );
    const titleY = await page
      .locator(".ta-board-title")
      .evaluate((el) => el.getBoundingClientRect().top);
    expect(segY).toBeLessThan(titleY);

    // 軸に戻っても1着のまま。深掘りの札も1着
    await lensTab(page, "軸").click();
    await expect(sum.locator(".ta-big-pct")).toHaveText("54.6%");
    await page
      .getByRole("button", { name: /^1号艇の差がつく材料 3項目/ })
      .click();
    await expect(
      page.getByRole("region", { name: "1号艇の詳しい情報" }),
    ).toContainText("このときの1着 22件中 59.1%（全体 54.6%）");

    const events = await page.evaluate(() =>
      window.__events.filter(
        (e) => e[0] === "event" && e[1] === "assist_target",
      ),
    );
    expect(events.map((e) => [e[2].assist_target, e[2].assist_lens])).toEqual([
      [2, "bet"],
    ]);
  });
});

test.describe("思考アシスト: 1号艇を軸にしたときの2着・3着（相手レンズ）と、よく出た2連単（spec D-44 (4)・D-46）", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("相手レンズに1号艇を軸にしたときの2着（会場の全レース・10,910件、spec D-48）。展開の形によく出た2連単", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page);
    await open(page);
    await lensTab(page, "相手").click();
    const sum = page.locator(".ta-sum");
    const box = sum.locator("section", {
      has: page.getByRole("heading", { name: "1号艇を軸にしたときの2着" }),
    });
    await expect(box).toBeVisible();
    await expect(box).toContainText("徳山の全レース 1号艇が1着の10,910件");
    const row = (b) => box.getByRole("row", { name: new RegExp(`^${b}号艇`) });
    await expect(row(2)).toContainText("38%");
    // 1号艇を軸にしたときは印が付かない（q_nw 基準。比べる数字は出さない）
    await expect(box).not.toContainText("問わず");
    await expect(box.locator(".ta-follow-m-up, .ta-follow-m-down")).toHaveCount(
      0,
    );
    await expect(row(1)).toContainText("軸（1着）");
    // 3着の列は出さない（spec D-48 (3)）
    await expect(box.getByRole("columnheader")).toHaveCount(0);

    await lensTab(page, "展開").click();
    await expect(sum).toContainText(
      "よく出た2連単: 1-3（24件）　1-4（17件）　1-2（14件）　3-1（13件）　3-4（12件）",
    );
  });
});

test.describe("思考アシスト: 買い目を同じタブの中に残す（2026-10-11 ユーザーの不具合報告）", () => {
  test.use({ viewport: { width: 375, height: 812 } });
  // 出走表とタブ・龍神ソナーの画面を挟むので、ほかの思考アシストのテストより重い（単独で約60秒）
  test.setTimeout(150000);
  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page);
  });

  async function markSheet(page) {
    await page
      .getByRole("button", { name: "マークシートを開く", exact: true })
      .click();
    const sheet = page.getByRole("dialog", { name: "マークシート" });
    for (const [boat, pos] of [
      [1, 1],
      [2, 2],
      [3, 2],
      [2, 3],
      [3, 3],
      [4, 3],
    ])
      await sheet
        .getByRole("button", { name: `${boat}号艇を${pos}着の候補に` })
        .click();
    await sheet.getByRole("spinbutton", { name: "予算" }).fill("2000");
    await page.getByRole("button", { name: "閉じる", exact: true }).click();
    await expect(footer(page)).toContainText("1-23-234（4点）");
  }

  test("マークシートの印・予算・着順・レンズは、龍神ソナーへ移ってブラウザで戻っても残る", async ({
    page,
  }) => {
    await open(page);
    await markSheet(page);
    await lensTab(page, "買い目").click();
    await page
      .getByRole("group", { name: "何着までで見るか" })
      .getByRole("button", { name: "3着以内" })
      .click();
    await page
      .getByRole("link", { name: /龍神ソナー/ })
      .first()
      .click();
    await expect(page).toHaveURL(
      // 龍神ソナーは別のタブ（2026-10-17、以前は ?tab=aiPrediction で AI予想タブに移っていた）
      new RegExp(`/race/${RACE_ID}\\?tab=sonar`),
    );
    await page.goBack();
    await expect(page).toHaveURL(/\/assist$/);
    await expect(footer(page)).toContainText("1-23-234（4点）");
    await expect(lensTab(page, "買い目")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(
      page
        .getByRole("group", { name: "何着までで見るか" })
        .getByRole("button", { name: "3着以内" }),
    ).toHaveAttribute("aria-pressed", "true");
    await page
      .getByRole("button", { name: "マークシートを開く", exact: true })
      .click();
    await expect(
      page
        .getByRole("dialog", { name: "マークシート" })
        .getByRole("spinbutton", { name: "予算" }),
    ).toHaveValue("2000");
  });

  test("上部の切り替えで出走表とタブへ移って戻る・再読み込みでも残る。保存はレースごとのキー", async ({
    page,
  }) => {
    await open(page);
    await markSheet(page);
    await page
      .getByRole("group", { name: "表示" })
      .getByRole("button", { name: "出走表とタブ" })
      .click();
    await expect(page).toHaveURL(new RegExp(`/race/${RACE_ID}$`));
    await page
      .getByRole("group", { name: "表示" })
      .getByRole("button", { name: /思考アシスト/ })
      .click();
    await expect(page).toHaveURL(/\/assist$/);
    await expect(footer(page)).toContainText("1-23-234（4点）");
    await page.reload();
    await expect(footer(page)).toContainText("1-23-234（4点）", {
      timeout: 20000,
    });
    const keys = await page.evaluate(() =>
      Object.keys(sessionStorage).filter((k) =>
        k.startsWith("boatai-user:assist:"),
      ),
    );
    expect(keys).toEqual([`boatai-user:assist:${RACE_ID}`]);
  });
});

test.describe("思考アシスト: 相手レンズ（spec D-46、2026-10-12 ユーザー承認 v4）", () => {
  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page);
  });

  test("375px: 相手のタブは機力と買い目の間。6艇に2着以内・3着以内、1号艇を軸にしたときの表、ガイドの⑤は相手", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page);
    const names = await page
      .getByRole("tablist", { name: "見方" })
      .getByRole("tab")
      .allTextContents();
    expect(names).toEqual(["軸", "展開", "機力", "相手", "買い目"]);
    await lensTab(page, "相手").click();
    await expect(page.locator(".ta-lens-q")).toContainText(
      "2着・3着に残るのは？",
    );
    const board = page.locator(".ta-board");
    await expect(board).toContainText("●2着以内・○3着以内");
    await expect(board).toContainText(
      "艇ごとに、その艇の深掘りと同じレースでの割合",
    );
    const lane1 = board.locator(".ta-lane").first();
    await expect(lane1).toContainText("2着以内 70%");
    await expect(lane1).toContainText("3着以内 79%");
    await expect(page.locator(".ta-sum")).toContainText(
      "1号艇を軸にしたときの2着",
    );

    await page.getByRole("button", { name: "ガイド" }).click();
    for (let i = 0; i < 4; i++)
      await page.getByRole("button", { name: "次へ" }).click();
    await expect(page.getByText("ガイド 5/6 ⑤相手")).toBeVisible();
    await expect(lensTab(page, "相手")).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  test("320px: タブ5つが1行で、どれも幅44px以上・高さがそろう。ガイドは問いの行へ移る", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await open(page);
    const boxes = await page
      .getByRole("tablist", { name: "見方" })
      .getByRole("tab")
      .evaluateAll((els) =>
        els.map((e) => {
          const r = e.getBoundingClientRect();
          return {
            w: r.width,
            h: r.height,
            top: r.top,
            wrap: e.scrollWidth > e.clientWidth,
          };
        }),
      );
    expect(boxes).toHaveLength(5);
    for (const b of boxes) {
      expect(b.w).toBeGreaterThanOrEqual(44);
      expect(b.wrap).toBe(false);
      expect(b.h).toBe(boxes[0].h);
      expect(b.top).toBe(boxes[0].top);
    }
    const guide = await page
      .getByRole("button", { name: "ガイド" })
      .evaluate((e) => e.getBoundingClientRect().top);
    expect(guide).toBeGreaterThan(boxes[0].top + boxes[0].h - 1);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
  });
});

/** 展開レンズの作り直し PR-1（spec D-47 (1)〜(3)、承認モック v2 docs/design/thinking-assist/flow-v2/mock） */
test.describe("思考アシスト: 展開レンズの図と結論（spec D-47、承認モック v2）", () => {
  // 固定の応答を差し替えるテストがあるので、各テストで routeThinkingAssistV16 を呼ぶ（unrouteAll は使わない決まり）

  test("展示後も図の横軸は平均ST（このコース）で、各艇に展示{r}位（6.84・6.84・6.89・6.83・6.90・6.89 → 2,2,4,1,6,4）", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page);
    await open(page);
    await lensTab(page, "展開").click();
    const board = page.getByRole("figure", { name: /展開/ });
    await expect(
      board.getByText("平均ST（このコース・枠なり・直近30走） 左ほど早い"),
    ).toBeVisible();
    // 図の見出し（横軸）は平均ST。展示ST は入口のボタン（ファン評価 1周目 指摘3・4）から開く6艇比較だけ
    await expect(board.locator(".ta-board-title")).not.toContainText("展示ST");
    const ranks = await page
      .locator(".ta-lane")
      .evaluateAll((lanes) =>
        lanes.map((l) => l.querySelector(".ta-tag-exh")?.textContent ?? null),
      );
    // 展示ST の順位と読まれないよう「展示タイム」と書く（ファン評価 1周目 指摘1）
    expect(ranks).toEqual([
      "展示タイム2位",
      "展示タイム2位",
      "展示タイム4位",
      "展示タイム1位",
      "展示タイム6位",
      "展示タイム4位",
    ]);
  });

  test("結論は図の上に置き、形の見立て（13%・65/501）と今日の展示1行（攻める3号艇は展示4位 → 25%・13/53）", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page);
    await open(page);
    await lensTab(page, "展開").click();
    const concl = page.locator(".ta-flow-concl");
    await expect(concl.getByText("2コース凹み", { exact: true })).toBeVisible();
    await expect(concl.getByText("（65/501）")).toBeVisible();
    await expect(
      concl.getByText(
        "今日の展示: 攻め手の3号艇は展示タイム4位。2コース凹みで攻め手が展示タイム3〜4位のとき1着 25%（13/53）",
      ),
    ).toBeVisible();
    const conclBox = await concl.boundingBox();
    const boardBox = await page.locator(".ta-board").boundingBox();
    expect(conclBox.y + conclBox.height).toBeLessThanOrEqual(boardBox.y + 1);
  });

  test("今日の区分が30件未満なら割合を出さず「…のときは4件だけ」で文を終える（wording-editor 指摘）", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page, {
      overrides: {
        scenario: (body) => {
          const mid = body.scenario?.attack?.d2?.by_exh?.mid;
          if (mid) mid.att_win = [1, 4];
          return body;
        },
      },
    });
    await open(page);
    await lensTab(page, "展開").click();
    await expect(page.locator(".ta-flow-today")).toHaveText(
      "今日の展示: 攻め手の3号艇は展示タイム4位。2コース凹みで攻め手が展示タイム3〜4位のときは4件だけ（少ないので割合は出さない）",
    );
  });

  test("展示前は今日の展示の1行と展示{r}位を出さない", async ({ page }) => {
    await routeThinkingAssistV16(page);
    await open(page);
    await page.getByRole("button", { name: "展示前", exact: true }).click();
    await lensTab(page, "展開").click();
    await expect(page.getByText("本番でこの形になるのは")).toBeVisible();
    await expect(page.getByText(/^今日の展示:/)).toHaveCount(0);
    await expect(page.locator(".ta-tag-exh")).toHaveCount(0);
  });
});

/** 展開レンズ PR-1 のファン評価 1周目（spec D-47） */
test.describe("思考アシスト: 展開レンズ PR-1 のファン評価 1周目", () => {
  test("指摘3・4: 展示後は図の上の「展示STを6艇で比べる」から展示ST の6艇比較に入れる", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page);
    await open(page);
    await lensTab(page, "展開").click();
    await page.getByRole("button", { name: "展示STを6艇で比べる ›" }).click();
    await expect(
      page.getByText("展示ST（本番のスタートとは別）を6艇で比べる"),
    ).toBeVisible();
  });

  test("指摘3: v16 の保存が無いレースは、展開の図にも平均ST を出せない理由を書き、展示ST へは入れる", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page, {
      overrides: { facts: () => ({ status: "not_saved" }) },
    });
    await open(page);
    await lensTab(page, "展開").click();
    const board = page.locator(".ta-board");
    await expect(board).toContainText("平均ST（直近30走）を出せない");
    await expect(
      page.getByRole("button", { name: "展示STを6艇で比べる ›" }),
    ).toBeVisible();
  });

  test("指摘2: 直近30走に切り替えたら、手がかりは「このコース」で見ていると書く", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page);
    await open(page);
    await lensTab(page, "展開").click();
    const note = page.getByText(
      "手がかりは平均ST（このコース・枠なり）で見ている。図は直近30走",
    );
    await expect(note).toHaveCount(0);
    await page
      .getByRole("group", { name: "使う平均ST" })
      .getByRole("button", { name: "直近30走" })
      .click();
    await expect(note).toBeVisible();
  });
});

/** 展開レンズの作り直し PR-2（spec D-47 (4)〜(7)、承認モック v2） */
test.describe("思考アシスト: 展開レンズの中身（spec D-47 PR-2、承認モック v2）", () => {
  test("もし2コース凹み: 決まり手の内訳 → 1着の艇 → 2連単。3連単は買い目レンズへ", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page);
    await open(page);
    await lensTab(page, "展開").click();
    await expect(
      page.getByText("攻め手の3号艇が1着の36件の決まり手"),
    ).toBeVisible();
    const tech = page.locator(".ta-tech-row");
    await expect(tech).toHaveText([
      /^まくり.*42%（15件）$/,
      /^まくり差し.*47%（17件）$/,
      /^差し.*6%（2件）$/,
      /^ほか.*6%（2件）$/,
    ]);
    await expect(
      page.getByText(/^2コース凹みのときによく出た2連単: 1-3/),
    ).toBeVisible();
    await expect(page.getByText(/^よく出た3連単:/)).toHaveCount(0);
    // 押すと買い目レンズへ（PR-2 ファン評価 1周目 指摘8）
    await page
      .getByRole("button", { name: "よく出た3連単は買い目レンズ ›" })
      .click();
    await expect(lensTab(page, "買い目")).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  test("今日の展示を入れると: 区分ごとの割合、今日の区分に札、全国の値と3〜4位の注記", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page);
    await open(page);
    await lensTab(page, "展開").click();
    await expect(
      page.getByText(
        "攻め手の3号艇（展示タイム4位）: 展示タイムの順位ごとの1着",
      ),
    ).toBeVisible();
    const today = page.locator(".ta-band-today");
    await expect(today).toHaveCount(2);
    await expect(today.first()).toContainText("3〜4位");
    await expect(today.first()).toContainText("25% （13/53）");
    await expect(today.nth(1)).toContainText("1〜2位");
    await expect(today.nth(1)).toContainText("42% （33/78）");
    // 全国の値は数字だけ。「順位が上ほど1着が多い」「差がはっきりしない」等の読み方は見出しの「?」へ（plan.md §14、G1 束5c）
    await expect(
      page.getByText("全国の全レースでは 1〜2位 24%・3〜4位 18%・5〜6位 13%", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByText("全国の全レースでは 1〜2位 59%・3〜4位 51%・5〜6位 46%", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.getByText(/順位が上ほど1着が多い|差がはっきりしない/)).toHaveCount(0);
    await page
      .getByRole("button", { name: /展示タイムの順位ごとの割合/ })
      .click();
    await expect(
      page.getByText(/割合の差が偶然でも動く/),
    ).toBeVisible();
  });

  test("展示前の今日の展示を入れるとは「展示の後に分かる」", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page);
    await open(page);
    await page.getByRole("button", { name: "展示前", exact: true }).click();
    await lensTab(page, "展開").click();
    await expect(
      page.getByText(
        "展示の後に分かる（攻める艇・1号艇の展示タイムの順位ごとの割合）",
      ),
    ).toBeVisible();
    await expect(page.locator(".ta-band-row")).toHaveCount(0);
  });

  test("進入: 展示が全艇枠なりなら全国の 93%（3,602/3,862）", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page);
    await open(page);
    await lensTab(page, "展開").click();
    await expect(
      page.getByText(
        "全国で、展示が全艇枠なりのとき本番も全艇枠なりは 93%（3,602/3,862）",
      ),
    ).toBeVisible();
  });

  test("オリジナル展示: 一周・まわり足の「6艇で一番」と効き目だけ（直線は出さない）。「秒数は機力レンズ」で機力へ", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page);
    await open(page);
    await lensTab(page, "展開").click();
    await expect(
      page.getByRole("heading", {
        name: "オリジナル展示（徳山）: 一周・まわり足の一番",
      }),
    ).toBeVisible();
    await expect(
      page.getByText("1号艇: 一周・まわり足とも6艇で一番"),
    ).toBeVisible();
    await expect(page.locator(".ta-org-best", { hasText: "直線" })).toHaveCount(
      0,
    );
    await page.getByRole("button", { name: /^秒数は機力レンズ/ }).click();
    await expect(lensTab(page, "機力")).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  test("形が2つ当てはまるとき（カド一撃・2コース凹み）は選べ、選んだ形で「もし」と今日の展示が変わる", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page, {
      overrides: {
        facts: (body) => {
          body.today.hints.course.kado4 = true;
          return body;
        },
      },
    });
    await open(page);
    await lensTab(page, "展開").click();
    const pick = page.getByRole("group", { name: "本番のスタートの形を選ぶ" });
    const kado = pick.getByRole("button", { name: /^カド一撃/ });
    const d2 = pick.getByRole("button", { name: /^2コース凹み/ });
    await expect(kado).toHaveAttribute("aria-pressed", "true");
    // 押せると分かる1行（PR-2 ファン評価 1周目 指摘7）
    await expect(
      page.getByText("当てはまる形が2つ。押すと下が変わる"),
    ).toBeVisible();
    await expect(kado).toContainText("25%（158/634）");
    await expect(page.getByText("もしカド一撃になったら")).toBeVisible();
    await expect(page.locator(".ta-flow-today")).toHaveText(
      "今日の展示: 攻め手の4号艇は展示タイム1位。カド一撃で攻め手が展示タイム1〜2位のとき1着 38%（56/146）",
    );
    await d2.click();
    await expect(d2).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("もし2コース凹みになったら")).toBeVisible();
    await expect(
      page.getByText(/^★平均STの手がかり（2コース凹み） ›$/),
    ).toBeVisible();
    await expect(page.locator(".ta-flow-today")).toContainText(
      "攻め手の3号艇は展示タイム4位",
    );
  });
});

/** BOA-845（spec D-48、承認モック v3 docs/design/thinking-assist/boa831/axis-any-mock） */
test.describe("思考アシスト: 2〜6号艇を軸にしたときの2着（BOA-845、spec D-48）", () => {
  test.use({ viewport: { width: 375, height: 812 } });
  const axisGroup = (page) =>
    page.getByRole("radiogroup", { name: "軸にする艇" });

  test("軸の艇を選ぶと見出し・結論・表・3連単が替わり、軸を問わない2着を並べる。導線は龍神ソナーの展開シナリオ", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page);
    await open(page);
    await lensTab(page, "相手").click();
    await expect(
      axisGroup(page).getByRole("radio", { name: "1号艇を軸" }),
    ).toHaveAttribute("aria-checked", "true");
    await expect(page.locator(".ta-follow-concl")).toHaveText(
      "1号艇が1着なら、2着は2号艇 38%",
    );
    await axisGroup(page).getByRole("radio", { name: "4号艇を軸" }).click();
    await expect(
      page.getByRole("heading", { name: "4号艇を軸にしたときの2着" }),
    ).toBeVisible();
    await expect(page.locator(".ta-follow-concl")).toHaveText(
      "4号艇が1着なら、2着は1号艇 37%",
    );
    // 印（q_nw 基準・5pt・95%区間・件数300以上。2026-10-12 ユーザー回答「推奨通り」）: 2号艇↓・3号艇↓・5号艇↑・6号艇↑、1号艇は無し。
    // ↑↓ でなく符号つきの差を出す（オーナー 2026-11-30、G1 束5d）
    const box4 = page.locator(".ta-sum section", {
      has: page.getByRole("heading", { name: "4号艇を軸にしたときの2着" }),
    });
    const mark = (b) =>
      box4
        .getByRole("row", { name: new RegExp(`^${b}号艇`) })
        .locator(".ta-follow-u");
    await expect(mark(1)).toHaveText("");
    await expect(mark(2)).toHaveText("-8ポイント");
    await expect(mark(3)).toHaveText("-7ポイント");
    await expect(mark(5)).toHaveText("+9ポイント");
    await expect(mark(6)).toHaveText("+7ポイント");
    await expect(box4).toContainText(
      "ポイントの差＝4号艇が1着のときの2着率から、その艇が1着でなかったレースでの2着率（4号艇を除いて割り直し）を引いた値（+は多い、-は少ない）。件数300件以上で、5ポイント以上かつぶれの範囲を超えるときだけ出す",
    );
    await expect(box4).not.toContainText(/[↑↓]|多め|少なめ/);
    await expect(page.locator(".ta-sum")).toContainText(
      "徳山の全レース 4号艇が1着の1,326件",
    );
    await expect(page.locator(".ta-sum")).toContainText(
      "よく出た3連単: 4-1-2（157件）",
    );
    await expect(page.locator(".ta-sum")).toContainText(
      "3着は軸の艇でほとんど変わらないので出さない。3着以内は図の ○ を見る",
    );
    const link = page.getByRole("link", {
      name: /着順の流れを見る（龍神ソナー）/,
    });
    await expect(link).toContainText("1着に4号艇を選んだ状態で開く");
    // 軸の艇を1着に選んだ状態で開く（BOA-847）
    await expect(link).toHaveAttribute(
      "href",
      `/race/${RACE_ID}?tab=sonar&sonar=scenario&first=4`,
    );
    // 押せる高さ（帯のボタン 52px、導線 44px）
    const h = await axisGroup(page)
      .getByRole("radio")
      .first()
      .evaluate((el) => el.getBoundingClientRect().height);
    expect(h).toBeGreaterThanOrEqual(52);
  });

  test("矢印キーで軸の艇を動かせる（radiogroup）", async ({ page }) => {
    await routeThinkingAssistV16(page);
    await open(page);
    await lensTab(page, "相手").click();
    await axisGroup(page).getByRole("radio", { name: "1号艇を軸" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(
      axisGroup(page).getByRole("radio", { name: "2号艇を軸" }),
    ).toHaveAttribute("aria-checked", "true");
    await expect(
      axisGroup(page).getByRole("radio", { name: "2号艇を軸" }),
    ).toBeFocused();
  });

  test("最初の軸: 1着の候補が1艇だけならその艇（「1着の候補に合わせた」）、選んだ艇は再読み込みしても残る", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page);
    await open(page);
    await lensTab(page, "買い目").click();
    await candidate(page, 4, 1).click();
    await lensTab(page, "相手").click();
    await expect(
      axisGroup(page).getByRole("radio", { name: "4号艇を軸" }),
    ).toHaveAttribute("aria-checked", "true");
    await expect(page.getByText("1着の候補に合わせた（4号艇）")).toBeVisible();
    await axisGroup(page).getByRole("radio", { name: "6号艇を軸" }).click();
    await expect(page.getByText(/^1着の候補に合わせた/)).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("tablist", { name: "見方" })).toBeVisible({
      timeout: 20000,
    });
    await lensTab(page, "相手").click();
    await expect(
      axisGroup(page).getByRole("radio", { name: "6号艇を軸" }),
    ).toHaveAttribute("aria-checked", "true");
  });
});
// BOA-990 ①: 買い目に券種（3連単・2連単）を足す（承認モック docs/design/assist-bet-types/mock/、2026-10-27 オーナー承認）
test.describe("思考アシスト: 買い目の券種（BOA-990）", () => {
  test.use({ viewport: { width: 375, height: 812 } });
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      window.__events = [];
      window.gtag = (...args) => window.__events.push(args);
    });
    await routeThinkingAssistV16(page);
  });
  const betTypes = (scope) => scope.getByRole("group", { name: "券種" });
  const compare = (page) =>
    page.getByRole("region", { name: "券種で比べる（同じ候補）" });

  test("券種で比べるに同じ候補の3連単・2連単が並び、2連単を押すとフッター・マークシートが2連単になる", async ({
    page,
  }) => {
    await open(page);
    await lensTab(page, "買い目").click();
    await candidate(page, 1, 1).click();
    await candidate(page, 2, 2).click();
    await candidate(page, 3, 2).click();
    await candidate(page, 4, 3).click();
    const rows = compare(page).locator("tbody tr");
    // 並びは承認モックの順（3連単｜3連複｜2連単｜2連複｜拡連複。BOA-990 ②・③）
    await expect(rows).toHaveCount(5);
    await expect(rows.nth(0)).toContainText(/3連単\s*1-23-4\s*2点/);
    await expect(rows.nth(1)).toContainText(/3連複\s*1=23=4\s*2点/);
    await expect(rows.nth(2)).toContainText(/2連単\s*1-23\s*2点/);
    await expect(rows.nth(3)).toContainText(/2連複\s*1=23\s*2点/);
    await expect(rows.nth(4)).toContainText(/拡連複\s*1=23\s*2点\s*—/);
    await expect(footer(page)).toContainText("3連単 1-23-4（2点）");

    // 行全体を押せる（券種の名前の外の、点数のセルを押す。承認モック 画面1）
    await rows.nth(2).locator("td").nth(2).click();
    await expect(footer(page)).toContainText("2連単 1-23（2点）");
    // レンズの艇の行の「3着」も、2連単では薄くして押せない（画面3）
    await expect(candidate(page, 4, 3)).toBeDisabled();
    await expect(
      page
        .locator(".ta-sum, .ta-split-fig, figure")
        .getByText("2連単は1着・2着の組。3着の段は使わない（入れた候補は残る）")
        .first(),
    ).toBeVisible();
    await expect(
      betTypes(page).getByRole("button", { name: "2連単" }),
    ).toHaveAttribute("aria-pressed", "true");
    const events = await page.evaluate(() =>
      window.__events
        .filter((e) => e[0] === "event" && e[1] === "assist_bet_type")
        .map((e) => e[2]),
    );
    expect(events).toEqual([
      {
        race_id: RACE_ID,
        assist_bet_type: "exacta",
        assist_bet_from: "compare",
      },
    ]);

    await page
      .getByRole("button", { name: "マークシートを開く", exact: true })
      .click();
    const sheet = page.getByRole("dialog", { name: "マークシート" });
    // マークシートを開いたイベントにも今の券種（計測の審査 P1）
    expect(
      await page.evaluate(() =>
        window.__events
          .filter((e) => e[0] === "event" && e[1] === "assist_sheet_open")
          .map((e) => e[2]),
      ),
    ).toEqual([
      { race_id: RACE_ID, assist_sheet: "mark", assist_bet_type: "exacta" },
    ]);
    // 2連単は3着の段を使わない（薄く残して押せない。入れた候補は残る）
    await expect(candidate(sheet, 4, 3)).toBeDisabled();
    await expect(candidate(sheet, 4, 3)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(
      sheet.getByText(
        "2連単は1着・2着の組。3着の段は使わない（入れた候補は残る）",
      ),
    ).toBeVisible();
    await expect(
      sheet.locator(".ta-table tbody tr").first().locator("td").first(),
    ).toHaveText("1-2");
    await expect(
      sheet.getByText("人気は2連単のオッズの順（30通りの中で）"),
    ).toBeVisible();
    // 類似の列は3連単だけ（BOA-1171 の答えまで）
    await expect(sheet.getByRole("columnheader", { name: "類似" })).toHaveCount(
      0,
    );
  });

  // BOA-990 ②: 3連複・2連複（着順を問わない）。組は各段から1艇ずつ選んだ組を昇順にまとめる（承認モック 画面1: 1=234=2345 は6点）
  test("3連複・2連複: 券種で比べるに 1=234=2345（6点）・1=234（3点）、組は「=」、段は「1艇目／順不同」", async ({
    page,
  }) => {
    await open(page);
    await lensTab(page, "買い目").click();
    await candidate(page, 1, 1).click();
    for (const b of [2, 3, 4]) await candidate(page, b, 2).click();
    for (const b of [2, 3, 4, 5]) await candidate(page, b, 3).click();
    const rows = compare(page).locator("tbody tr");
    await expect(rows).toHaveCount(5);
    await expect(rows.nth(0)).toContainText(/3連単\s*1-234-2345\s*9点/);
    await expect(rows.nth(1)).toContainText(/3連複\s*1=234=2345\s*6点/);
    await expect(rows.nth(2)).toContainText(/2連単\s*1-234\s*3点/);
    await expect(rows.nth(3)).toContainText(/2連複\s*1=234\s*3点/);

    await betTypes(page)
      .getByRole("button", { name: "3連複", exact: true })
      .click();
    await expect(footer(page)).toContainText("3連複 1=234=2345（6点）");
    // 図の艇の行の段の名前は「1艇目・2艇目・3艇目」で、札の近くに「順不同」（ファン評価1周目 P2-2）
    await expect(
      page.getByRole("button", { name: "2号艇を3艇目の候補に" }),
    ).toHaveAttribute("aria-pressed", "true");
    const pos2 = page.getByRole("group", { name: "2号艇の候補" });
    await expect(pos2.locator(".ta-pos3-cap")).toHaveText("順不同");
    await expect(
      pos2.getByRole("button", { name: "2号艇を1艇目の候補に" }),
    ).toHaveText("1艇目");
    await page
      .getByRole("button", { name: "マークシートを開く", exact: true })
      .click();
    const sheet = page.getByRole("dialog", { name: "マークシート" });
    await expect(
      sheet.locator(".ta-ms-h").filter({ hasText: "1艇目" }),
    ).toHaveText("1艇目順不同");
    const first = sheet.locator(".ta-table tbody tr").first().locator("td");
    await expect(first.first()).toHaveText("1=2=3");
    await expect(
      sheet.getByText("人気は3連複のオッズの順（20通りの中で）"),
    ).toBeVisible();
    await expect(sheet.getByRole("columnheader", { name: "類似" })).toHaveCount(
      0,
    );
    expect(
      await page.evaluate(() =>
        window.__events
          .filter((e) => e[0] === "event" && e[1] === "assist_sheet_open")
          .map((e) => e[2].assist_bet_type),
      ),
    ).toEqual(["trio"]);

    // 2連複は3段目を薄く残して押せない（入れた候補は残る）
    await betTypes(sheet)
      .getByRole("button", { name: "2連複", exact: true })
      .click();
    await expect(sheet.getByText("3点", { exact: true })).toBeVisible();
    await expect(
      sheet.getByRole("button", { name: "2号艇を3艇目の候補に" }),
    ).toBeDisabled();
    await expect(
      sheet.getByRole("button", { name: "2号艇を3艇目の候補に" }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      sheet.getByText(
        "2連複は2艇の組。3段目は使わない（入れた候補は残る。3連の券種に戻すと使う）",
      ),
    ).toBeVisible();
    await expect(first.first()).toHaveText("1=2");
    await expect(
      sheet.getByText("人気は2連複のオッズの順（15通りの中で）"),
    ).toBeVisible();
    // ボックス: 1〜4号艇（使う2段に入れた艇）の2連複ボックスは6点。3段目は触らない
    await sheet.getByRole("button", { name: "選んだ艇でボックス" }).click();
    await expect(sheet.getByText("6点", { exact: true })).toBeVisible();
  });

  // セルフレビュー #6: 比べる表の行から連複へ替えたイベントと、再読み込みでの券種の復元
  test("比べる表の2連複の行を押すと assist_bet_type=quinella（compare）、再読み込みしても2連複", async ({
    page,
  }) => {
    await open(page);
    await lensTab(page, "買い目").click();
    await candidate(page, 1, 1).click();
    await candidate(page, 2, 2).click();
    await compare(page).locator("tbody tr").nth(3).locator("td").nth(2).click();
    await expect(footer(page)).toContainText("2連複 1=2（1点）");
    expect(
      await page.evaluate(() =>
        window.__events
          .filter((e) => e[0] === "event" && e[1] === "assist_bet_type")
          .map((e) => e[2]),
      ),
    ).toEqual([
      {
        race_id: RACE_ID,
        assist_bet_type: "quinella",
        assist_bet_from: "compare",
      },
    ]);
    await page.reload();
    await expect(footer(page)).toContainText("2連複 1=2（1点）", {
      timeout: 20000,
    });
  });

  // 連複のオッズは昇順のキー（race_odds.quinella_all "1-2"）。表の組・人気・合成はそのキーで引く
  test("2連複のオッズは quinella_all の昇順のキーで引き、合成オッズが出る", async ({
    page,
  }) => {
    await page.route("**/rest/v1/race_odds?*", async (route) => {
      const res = await fetchRecorded(route);
      const rows = await res.json();
      for (const row of rows)
        if (row.quinella_all)
          row.quinella_all = Object.fromEntries(
            Object.keys(row.quinella_all).map((k) => [k, k === "1-2" ? 2 : 50]),
          );
      await route.fulfill(res.fulfillOptions({ json: rows }));
    });
    await open(page);
    await lensTab(page, "買い目").click();
    await candidate(page, 2, 1).click();
    await candidate(page, 1, 2).click();
    await betTypes(page)
      .getByRole("button", { name: "2連複", exact: true })
      .click();
    // 段の順（1艇目=2、2艇目=1）に関係なく組は 1=2、オッズ 2.0 → 合成 2.00
    await expect(footer(page)).toContainText("2連複 2=1（1点）");
    await expect(footer(page)).toContainText("合成 2.00");
  });

  // BOA-990 ③: 拡連複（承認モック 画面1・2）。wide_all は {low, high}。オッズは幅のまま、払戻・トリガミ・人気・倍率は下限で
  // 「その組だけ当たったとき」。合成オッズは出さない（比べる表は「—」、フッターは代わりの1行）
  test("拡連複: 1=234（3点）、オッズは「下限〜上限」、払戻（下限）・トリガミは下限、合成オッズは出さない", async ({
    page,
  }) => {
    const wide = { "1-2": [1.5, 2], "1-3": [2, 3], "1-4": [3, 4] };
    await page.route("**/rest/v1/race_odds?*", async (route) => {
      const res = await fetchRecorded(route);
      const rows = await res.json();
      for (const row of rows)
        if (row.wide_all)
          row.wide_all = Object.fromEntries(
            Object.keys(row.wide_all).map((k) => {
              const [low, high] = wide[k] ?? [10, 12];
              return [k, { low, high }];
            }),
          );
      await route.fulfill(res.fulfillOptions({ json: rows }));
    });
    await open(page);
    await lensTab(page, "買い目").click();
    await candidate(page, 1, 1).click();
    for (const b of [2, 3, 4]) await candidate(page, b, 2).click();
    await candidate(page, 5, 3).click();
    const rows = compare(page).locator("tbody tr");
    await expect(rows.nth(4)).toContainText(/拡連複\s*1=234\s*3点\s*—/);
    await expect(compare(page)).toContainText(
      "拡連複は複数の組が同時に当たることがあるので、合成オッズを出さない（組ごとのオッズの表で見る）",
    );

    await betTypes(page)
      .getByRole("button", { name: "拡連複", exact: true })
      .click();
    await expect(footer(page)).toContainText("拡連複 1=234（3点）");
    await expect(footer(page)).toContainText(
      "合成オッズは出さない（組ごとに見る）",
    );
    await expect(footer(page)).not.toContainText(/合成 \d/);
    // 段は2連複と同じ「1艇目・2艇目（順不同）」、3段目は薄く残して押せない
    await expect(
      page.getByRole("button", { name: "5号艇を3艇目の候補に" }),
    ).toBeDisabled();

    await page
      .getByRole("button", { name: "マークシートを開く", exact: true })
      .click();
    const sheet = page.getByRole("dialog", { name: "マークシート" });
    await expect(
      sheet.getByText(
        "拡連複は2艇の組。3段目は使わない（入れた候補は残る。3連の券種に戻すと使う）",
      ),
    ).toBeVisible();
    await expect(
      sheet.getByRole("columnheader", { name: "払戻（下限）" }),
    ).toBeVisible();
    const body = sheet.locator(".ta-table tbody tr");
    await expect(body).toHaveCount(4);
    const first = body.first().locator("td");
    await expect(first.nth(0)).toHaveText("1=2");
    await expect(first.nth(1)).toHaveText("1.5〜2.0");
    await expect(first.nth(2)).toHaveText("1番");
    await expect(body.nth(2).locator("td").nth(1)).toHaveText("3.0〜4.0");
    // 下限 1.5・2.0・3.0 の均等払戻（合成 0.67 相当）はどれもその組だけ当たると予算を下回る
    for (let i = 0; i < 3; i++)
      await expect(body.nth(i).locator("td").last()).toContainText("トリガミ");
    // 合計の行の倍率は組ごとの幅。表のオッズの「〜」（下限〜上限）と読み違えないよう「から」で書く（ファン評価1周目 P2-1）
    await expect(body.last()).toContainText(
      /1組だけ当たったときの倍率 \d\.\d\d倍から\d\.\d\d倍（当たる組による）/,
    );
    await expect(body.last()).not.toContainText(/\d〜\d/);
    await expect(
      sheet.getByText(
        "拡連複のオッズは公式の下限〜上限。払戻とトリガミは下限で、その組だけ当たったときの値で計算",
      ),
    ).toBeVisible();
    await expect(
      sheet.getByText(
        "拡連複は3着以内の2艇の組なので、同じレースで最大3組が当たることがある（そのときの払戻は組ごとの和）",
      ),
    ).toBeVisible();
    await expect(
      sheet.getByText("人気は拡連複のオッズの下限の順（15通りの中で）"),
    ).toBeVisible();
    // 合成オッズの行・合成オッズの1.0未満のトリガミの行は出さない
    await expect(sheet.getByText(/^合成 /)).toHaveCount(0);
    await expect(sheet.getByText(/合成オッズが1\.0未満/)).toHaveCount(0);
    await expect(sheet.getByRole("columnheader", { name: "類似" })).toHaveCount(
      0,
    );
    expect(
      await page.evaluate(() =>
        window.__events
          .filter((e) => e[0] === "event" && e[1] === "assist_bet_type")
          .map((e) => e[2].assist_bet_type),
      ),
    ).toEqual(["wide"]);
    // 券種は同じレースの中で覚える
    await page.reload();
    await expect(footer(page)).toContainText("拡連複 1=234（3点）", {
      timeout: 20000,
    });

    // 1点だけのときは倍率を1つの値で（「1.50倍から1.50倍」にしない。ファン評価2周目 P2-1）
    await lensTab(page, "買い目").click();
    for (const b of [3, 4])
      await page
        .getByRole("button", { name: `${b}号艇を2艇目の候補に` })
        .click();
    await expect(footer(page)).toContainText("拡連複 1=2（1点）");
    await page
      .getByRole("button", { name: "マークシートを開く", exact: true })
      .click();
    const total = page
      .getByRole("dialog", { name: "マークシート" })
      .locator(".ta-table tbody tr")
      .last();
    await expect(total).toContainText("1組だけ当たったときの倍率 1.50倍");
    await expect(total).not.toContainText("から");
  });

  test("選んだ艇でボックスは使う段をそろえ、元に戻すで押す前に戻る", async ({
    page,
  }) => {
    await open(page);
    await lensTab(page, "買い目").click();
    await candidate(page, 1, 1).click();
    await candidate(page, 2, 2).click();
    await candidate(page, 3, 2).click();
    await page
      .getByRole("button", { name: "マークシートを開く", exact: true })
      .click();
    const sheet = page.getByRole("dialog", { name: "マークシート" });
    await betTypes(sheet).getByRole("button", { name: "2連単" }).click();
    await expect(sheet.getByText("2点", { exact: true })).toBeVisible();
    await sheet.getByRole("button", { name: "選んだ艇でボックス" }).click();
    // 1・2・3 の2連単ボックスは6点。3着の段は触らない
    await expect(sheet.getByText("6点", { exact: true })).toBeVisible();
    await expect(candidate(sheet, 1, 3)).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await sheet.getByRole("button", { name: "元に戻す" }).click();
    await expect(sheet.getByText("2点", { exact: true })).toBeVisible();
    await expect(sheet.getByRole("button", { name: "元に戻す" })).toHaveCount(
      0,
    );
  });

  test("選んだ券種は同じタブの中で残る（再読み込みしても2連単）", async ({
    page,
  }) => {
    await open(page);
    await lensTab(page, "買い目").click();
    await candidate(page, 1, 1).click();
    await candidate(page, 2, 2).click();
    await betTypes(page).getByRole("button", { name: "2連単" }).click();
    await expect(footer(page)).toContainText("2連単 1-2（1点）");
    await page.reload();
    await expect(footer(page)).toContainText("2連単 1-2（1点）", {
      timeout: 20000,
    });
  });

  // mock-diff 2: 締切前（結果の無いレース）のスナップショットは「オッズは HH:MM の値。締切まで変わる」（承認モック 画面1・2）
  test("締切前のレースは、買い目の下に「オッズは HH:MM の値。締切まで変わる」", async ({
    page,
  }) => {
    const dropResult = (v) => {
      if (Array.isArray(v)) return v.forEach(dropResult);
      if (v && typeof v === "object") {
        if (v.raceId === RACE_ID || v.race_id === RACE_ID) v.result = null;
        Object.values(v).forEach(dropResult);
      }
    };
    await page.route("**/api/predictions/**", async (route) => {
      const res = await fetchRecorded(route);
      const body = await res.json();
      dropResult(body);
      await route.fulfill(res.fulfillOptions({ json: body }));
    });
    await open(page);
    await lensTab(page, "買い目").click();
    await candidate(page, 1, 1).click();
    await candidate(page, 2, 2).click();
    await betTypes(page).getByRole("button", { name: "2連単" }).click();
    await expect(
      page
        .locator(".ta-sum")
        .getByText(/^オッズは\d{1,2}:\d{2}の値。締切まで変わる$/),
    ).toBeVisible();
    await expect(
      page.locator(".ta-sum").getByText(/確定オッズではない/),
    ).toHaveCount(0);
  });

  // 図の「1着人気」は券種によらずいつも3連単の合成（2026-10-28 オーナー決定 案 c）。2連単の 1-x を全部 5.0 倍に
  // 書き換えても（2連単の合成なら1号艇が 1.0倍）、券種のタブで順位・倍率が動かない
  test("券種のタブを替えても、図の「3連単から見た1着人気」の順位・倍率は動かない", async ({
    page,
  }) => {
    await page.route("**/rest/v1/race_odds?*", async (route) => {
      const res = await fetchRecorded(route);
      const rows = await res.json();
      for (const row of rows)
        if (row.exacta_all)
          row.exacta_all = Object.fromEntries(
            Object.keys(row.exacta_all).map((k) => [
              k,
              k.startsWith("1-") ? 5 : 50,
            ]),
          );
      await route.fulfill(res.fulfillOptions({ json: rows }));
    });
    await open(page);
    await lensTab(page, "買い目").click();
    const fig = page.getByRole("figure", { name: /レースの図/ });
    const pops = () => fig.getByText(/^3連単から見た1着人気/).allInnerTexts();
    await expect(fig.getByText(/^3連単から見た1着人気/)).toHaveCount(6);
    const base = await pops();
    expect(base.join()).not.toMatch(/（1\.0倍）/);
    await expect(
      fig.getByText("1着になる組のオッズ（3連単の合成。公式の単勝人気とは別）"),
    ).toBeAttached();
    for (const name of ["3連複", "2連単", "2連複", "3連単"]) {
      await betTypes(page).getByRole("button", { name, exact: true }).click();
      await expect(
        betTypes(page).getByRole("button", { name, exact: true }),
      ).toHaveAttribute("aria-pressed", "true");
      expect(await pops()).toEqual(base);
    }
  });

  // ファン評価2周目 P2-1: オッズの無い組（2026-10-27 蒲郡10R の 3-6・6-3 と同じ形）は点数を分け、組番を出す。
  // 図の1着人気はいつも3連単の合成なので、3連単の 3-6-x・6-3-x も欠くと3・6号艇に注記が出る
  test("オッズの無い組があると「5点（オッズあり4点）」・組番の注記、図の見出しは3連単の合成", async ({
    page,
  }) => {
    await page.route("**/rest/v1/race_odds?*", async (route) => {
      const res = await fetchRecorded(route);
      const rows = await res.json();
      for (const row of rows)
        if (row.exacta_all) {
          delete row.exacta_all["3-6"];
          delete row.exacta_all["6-3"];
          for (const k of Object.keys(row.trifecta_all ?? {}))
            if (/^(3-6|6-3)-/.test(k)) delete row.trifecta_all[k];
        }
      await route.fulfill(res.fulfillOptions({ json: rows }));
    });
    await open(page);
    await lensTab(page, "買い目").click();
    await candidate(page, 3, 1).click();
    for (const b of [1, 2, 4, 5, 6]) await candidate(page, b, 2).click();
    await betTypes(page).getByRole("button", { name: "2連単" }).click();
    await expect(compare(page).locator("tbody tr").nth(2)).toContainText(
      "5点（オッズあり4点）",
    );
    await expect(footer(page)).toContainText("（5点・オッズあり4点）");
    const fig = page.getByRole("figure", { name: /レースの図/ });
    await expect(
      fig.getByText("1着になる組のオッズ（3連単の合成。公式の単勝人気とは別）"),
    ).toBeAttached();
    await expect(
      fig.getByText("3・6号艇の1着人気は、オッズの無い組を除いた合成"),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "マークシートを開く", exact: true })
      .click();
    const sheet = page.getByRole("dialog", { name: "マークシート" });
    await expect(
      sheet.getByText("オッズの無い1点（3-6）は配分と合成に入れていない"),
    ).toBeVisible();
  });

  // セルフレビュー P2: 締切時オッズだけの取得の失敗で、図・買い目のオッズ全体を失敗にしない
  test("締切時オッズの取得に失敗しても、スナップショットのオッズで買い目を出し、取れなかったことを書く", async ({
    page,
  }) => {
    await page.route("**/rest/v1/race_odds_final*", (route) =>
      route.fulfill({ status: 500, json: { message: "boom" } }),
    );
    await open(page);
    await lensTab(page, "買い目").click();
    await candidate(page, 1, 1).click();
    await candidate(page, 2, 2).click();
    await candidate(page, 3, 3).click();
    await expect(footer(page)).toContainText(/合成 \d/);
    await page
      .getByRole("button", { name: "マークシートを開く", exact: true })
      .click();
    const sheet = page.getByRole("dialog", { name: "マークシート" });
    await expect(sheet.locator(".ta-table tbody tr").first()).toBeVisible();
    await expect(
      sheet.getByText(
        "締切時オッズを取れなかったので、取り込んだ最後の値で出している",
      ),
    ).toBeVisible();
    await expect(sheet.getByText(/オッズの取得に失敗/)).toHaveCount(0);
  });

  // セルフレビュー P3: 3連単のオッズはあるのに2連単だけ無いとき、「締切の約1時間前から出る」と書かない
  test("2連単のオッズだけが無いときは「2連単のオッズは取れていない」", async ({
    page,
  }) => {
    await page.route("**/rest/v1/race_odds?*", async (route) => {
      const res = await fetchRecorded(route);
      const rows = await res.json();
      for (const row of rows) row.exacta_all = null;
      await route.fulfill(res.fulfillOptions({ json: rows }));
    });
    await open(page);
    await lensTab(page, "買い目").click();
    await candidate(page, 1, 1).click();
    await candidate(page, 2, 2).click();
    await betTypes(page).getByRole("button", { name: "2連単" }).click();
    await expect(footer(page)).toContainText("2連単のオッズは取れていない");
    await expect(footer(page)).not.toContainText("締切の約1時間前");
  });

  // セルフレビュー P3: ボックスは使う段の数だけ艇が無いと押せない（3連単で2艇だと0点になる）
  test("3連単で2艇しか選んでいないときは「選んだ艇でボックス」を押せない", async ({
    page,
  }) => {
    await open(page);
    await lensTab(page, "買い目").click();
    await candidate(page, 1, 1).click();
    await candidate(page, 2, 2).click();
    await page
      .getByRole("button", { name: "マークシートを開く", exact: true })
      .click();
    const sheet = page.getByRole("dialog", { name: "マークシート" });
    await expect(
      sheet.getByRole("button", { name: "選んだ艇でボックス" }),
    ).toBeDisabled();
    await betTypes(sheet).getByRole("button", { name: "2連単" }).click();
    await expect(
      sheet.getByRole("button", { name: "選んだ艇でボックス" }),
    ).toBeEnabled();
  });

  test("締切時オッズ（race_odds_final）がある券種はその値で、「確定オッズではない」を出さない", async ({
    page,
  }) => {
    await page.route("**/rest/v1/race_odds_final*", (route) =>
      route.fulfill({
        json: [
          {
            captured_at: "2026-10-06T08:00:00+00:00",
            win_all: null,
            place_all: null,
            trifecta_all: null,
            trio_all: null,
            exacta_all: { "1-2": 3.3, "1-3": 7.7 },
            quinella_all: null,
            wide_all: null,
          },
        ],
      }),
    );
    await open(page);
    await lensTab(page, "買い目").click();
    await candidate(page, 1, 1).click();
    await candidate(page, 2, 2).click();
    await betTypes(page).getByRole("button", { name: "2連単" }).click();
    await page
      .getByRole("button", { name: "マークシートを開く", exact: true })
      .click();
    const sheet = page.getByRole("dialog", { name: "マークシート" });
    const first = sheet.locator(".ta-table tbody tr").first().locator("td");
    await expect(first.nth(0)).toHaveText("1-2");
    await expect(first.nth(1)).toHaveText("3.3");
    await expect(
      sheet.getByText("オッズは公式の締切時オッズ。返還があると配当は変わる"),
    ).toBeVisible();
    await expect(sheet.getByText(/確定オッズではない/)).toHaveCount(0);
    // 締切時オッズの無い3連単はスナップショットのまま（従来の注記）
    await betTypes(sheet).getByRole("button", { name: "3連単" }).click();
    await candidate(sheet, 3, 3).click();
    await expect(sheet.getByText(/確定オッズではない/)).toBeVisible();
  });

  // 2026-10-28 オーナー決定: 締切後（単勝の締切時オッズがある）は図の1着人気を公式の単勝で出す。券種のタブで動かない
  test("締切時の単勝（race_odds_final.win_all）があると、図は「1着人気（公式の単勝）」で単勝の順", async ({
    page,
  }) => {
    await page.route("**/rest/v1/race_odds_final*", (route) =>
      route.fulfill({
        json: [
          {
            captured_at: "2026-10-06T08:00:00+00:00",
            win_all: { 1: 9.9, 2: 1.5, 3: 0, 4: 20.4, 5: 40.0, 6: 6.6 },
            place_all: null,
            trifecta_all: null,
            trio_all: null,
            exacta_all: null,
            quinella_all: null,
            wide_all: null,
          },
        ],
      }),
    );
    await open(page);
    await lensTab(page, "買い目").click();
    const fig = page.getByRole("figure", { name: /レースの図/ });
    await expect(
      fig.getByText("1着のオッズ（公式の単勝の締切時オッズ）"),
    ).toBeAttached();
    const pops = () => fig.getByText(/^1着人気（公式の単勝）/).allInnerTexts();
    // 票0の3号艇は値を出さないので5艇
    await expect(fig.getByText(/^1着人気（公式の単勝）/)).toHaveCount(5);
    const base = await pops();
    expect(base.join()).toMatch(/1番（1\.5倍）/);
    await expect(fig.getByText(/^3連単から見た1着人気/)).toHaveCount(0);
    for (const name of ["2連単", "3連複"]) {
      await betTypes(page).getByRole("button", { name, exact: true }).click();
      expect(await pops()).toEqual(base);
    }
  });
});

test.describe("思考アシスト: 開いたままのページのオッズ（BOA-1180）", () => {
  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page);
  });

  // 例のレース（徳山10R、締切 13:14）の録画のスナップショットは -10 が 13:04:38、-5 が 13:09:38。
  // 13:07 に開くと -10 の値が出る。次の窓（-5）の値が DB に入った後（13:10:30）に読み直し、ヘッダーの時刻が進む。
  // 直す前は最初の1回しか読まず、締切まで 13:04 の値のままだった
  test("次の窓の値が DB に入る時刻に読み直し、新しいオッズを出す", async ({
    page,
  }) => {
    await page.clock.install({ time: new Date("2026-10-06T13:07:00+09:00") });
    let reads = 0;
    await page.route("**/rest/v1/race_odds*", async (route) => {
      if (route.request().url().includes("race_odds_final"))
        return route.fallback();
      reads += 1;
      const res = await fetchRecorded(route);
      const rows = await res.json();
      // 1回目は 13:05 より前の行だけ（-10 まで）、2回目以降は -5 まで
      const until = Date.parse(
        reads === 1 ? "2026-10-06T13:05:00+09:00" : "2026-10-06T13:10:00+09:00",
      );
      await route.fulfill(
        res.fulfillOptions({
          json: rows.filter((r) => Date.parse(r.captured_at) < until),
        }),
      );
    });
    await open(page);
    await expect(page.getByText("オッズ 13:04時点").first()).toBeVisible();
    expect(reads).toBe(1);
    // 読み直しの予約は出走表（締切の時刻）が届いた後に入る。予約の前に時計を進めると予約が先へずれるので、
    // 15秒ずつ進めて新しい値が出るまで待つ（13:10:30 の読み直しの前に 13:09 は出ない）
    await page.clock.runFor(3 * 60_000);
    expect(reads).toBe(1);
    await expect(async () => {
      await page.clock.runFor(15_000);
      await expect(page.getByText("オッズ 13:09時点").first()).toBeVisible({
        timeout: 1000,
      });
    }).toPass({ timeout: 30_000 });
    expect(reads).toBe(2);
  });
});
