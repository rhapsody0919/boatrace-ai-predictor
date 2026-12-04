import { test, expect } from "./fixtures.js";

// 決まり手タブの「全会場を並べる」: 艇番を選ぶと、24会場を1行ずつ、その艇番の1着の中の決まり手の100%積み上げ棒で並べる。
// 数字は会場1つの取得（getWinningTechniqueStats）を24会場ぶん呼んだ物で、会場1つの棒と同じ percentage を使う。
// 並びの既定は、その艇番で全会場を足して一番多い決まり手の割合の高い順。1着30回未満の会場は回数で書き、下にまとめる

// [会場, 艇番, 決まり手, 回数, その艇番の1着の回数, 割合]
const ROWS = [
  [2, 1, "逃げ", 200, 220, 90.91],
  [2, 1, "差し", 20, 220, 9.09],
  [2, 4, "まくり", 46, 89, 51.69],
  [2, 4, "まくり差し", 25, 89, 28.09],
  [2, 4, "差し", 14, 89, 15.73],
  [2, 4, "抜き", 3, 89, 3.37],
  [2, 4, "恵まれ", 1, 89, 1.12],
  [9, 4, "まくり", 12, 20, 60],
  [9, 4, "差し", 8, 20, 40],
  [19, 4, "まくり", 27, 42, 64.29],
  [19, 4, "差し", 10, 42, 23.81],
  [19, 4, "まくり差し", 5, 42, 11.9],
  // 6号艇は全会場が1着30回未満
  [2, 6, "まくり", 12, 20, 60],
  [2, 6, "まくり差し", 8, 20, 40],
  [19, 6, "差し", 5, 10, 50],
  [19, 6, "まくり", 5, 10, 50],
];

function venueRows(venue) {
  return ROWS.filter((row) => row[0] === venue).map(
    ([venue_code, boat_number, winning_technique, count_90days, total_races, percentage]) => ({
      venue_code,
      boat_number,
      winning_technique,
      count_90days,
      total_races,
      percentage,
      last_updated: "2026-12-02",
    }),
  );
}

async function routeStats(page, { failVenue = null } = {}) {
  await page.route("**/rest/v1/winning_technique_stats?*", (route) => {
    const venue = Number(new URL(route.request().url()).searchParams.get("venue_code")?.replace("eq.", ""));
    if (venue === failVenue) return route.fulfill({ status: 500, json: { message: "boom" } });
    return route.fulfill({ json: venueRows(venue) });
  });
}

const tickTexts = (page) => page.locator(".wt-av .recharts-yAxis-tick-labels text");

test("全会場を並べる: 4号艇をまくりの多い順に並べ、30回未満の会場は回数で下にまとめる", async ({ page }) => {
  await routeStats(page);
  await page.goto("/winning-technique?tab=technique&venue_code=2");

  // 既定は今の1会場の表示。戸田の4号艇のまくりは 51.69% → 棒の中は 52%
  await expect(page.getByRole("button", { name: "1会場の艇番ごと" })).toHaveAttribute("aria-pressed", "true");
  const single = page.locator(".winning-technique-container");
  await expect(single.locator("select")).toHaveValue("02");
  await expect(single.locator(".recharts-label-list text", { hasText: "52%" })).toHaveCount(1);

  await page.getByRole("button", { name: "全会場を並べる" }).click();
  await expect(page.locator(".winning-technique-container")).toHaveCount(0);
  // 切り替えは URL に載る（GA4 の page_view で数え、X から直に開ける）。ほかのパラメータは残す
  await expect(page).toHaveURL(/[?&]view=all(&|$)/);
  await expect(page).toHaveURL(/[?&]venue_code=2(&|$)/);
  const view = page.locator(".wt-av");
  await expect(view.locator("#wt-av-lane")).toHaveValue("4");
  await expect(view.locator("#wt-av-sort")).toHaveValue("まくり");
  await expect(tickTexts(page)).toHaveText(["下関 1着42回", "戸田 1着89回", "津 1着20回"]);
  await expect(view.locator(".wt-av-base")).toContainText("4号艇・過去90日・3会場（2026-12-02 更新）");
  // 会場1つの棒と同じ数字（戸田 52%）。津（20回）は割合でなく回数
  await expect(view.locator(".recharts-label-list text", { hasText: "52%" })).toHaveCount(1);
  await expect(view.locator(".recharts-label-list text", { hasText: "12回" })).toHaveCount(1);
  await expect(view.locator(".recharts-label-list text", { hasText: "60%" })).toHaveCount(0);
  await expect(view.locator(".wt-av-note")).toContainText("30回未満");

  // 並べた決まり手は積み上げの先頭（凡例の先頭）へ。並びを替えても前の順が残らない
  const legend = view.locator(".recharts-legend-item-text");
  await expect(legend.first()).toHaveText("まくり");
  await view.locator("#wt-av-sort").selectOption("差し");
  await expect(legend.first()).toHaveText("差し");
  // 差し: 下関 23.81% > 戸田 15.73%、津（20回）は下
  await expect(tickTexts(page)).toHaveText(["下関 1着42回", "戸田 1着89回", "津 1着20回"]);

  await view.locator("#wt-av-sort").selectOption("venue");
  await expect(tickTexts(page)).toHaveText(["戸田 1着89回", "津 1着20回", "下関 1着42回"]);

  // 枠を変えると並びはその枠で一番多い決まり手に戻る
  await view.locator("#wt-av-lane").selectOption("1");
  await expect(view.locator("#wt-av-sort")).toHaveValue("逃げ");
  await expect(tickTexts(page)).toHaveText(["戸田 1着220回"]);
  await expect(legend.first()).toHaveText("逃げ");

  // 全会場が1着30回未満の艇番は、割合で並べないので並びを場コード順に固定し、選べなくする
  await view.locator("#wt-av-lane").selectOption("6");
  await expect(view.locator("#wt-av-sort")).toHaveValue("venue");
  await expect(view.locator("#wt-av-sort")).toBeDisabled();
  await expect(tickTexts(page)).toHaveText(["戸田 1着20回", "下関 1着10回"]);

  // 戻すと ?view が消える
  await page.getByRole("button", { name: "1会場の艇番ごと" }).click();
  await expect(page.locator(".winning-technique-container")).toHaveCount(1);
  await expect(page).not.toHaveURL(/view=/);
});

test("全会場を並べる: ?view=all で開くと最初から全会場の表示", async ({ page }) => {
  await routeStats(page);
  await page.goto("/winning-technique?tab=technique&view=all");
  await expect(page.getByRole("button", { name: "全会場を並べる" })).toHaveAttribute("aria-pressed", "true");
  await expect(tickTexts(page)).toHaveText(["下関 1着42回", "戸田 1着89回", "津 1着20回"]);

  // ほかのタブへ移ると ?view は消える（GA4 で view=all の行を数えるため）
  await page.getByRole("button", { name: "💔 負け決まり手", exact: true }).click();
  await expect(page).toHaveURL(/[?&]tab=losing(&|$)/);
  await expect(page).not.toHaveURL(/view=/);
});

test("全会場を並べる: 1会場でも取得に失敗したら、データなしでなく取得の失敗を出す", async ({ page }) => {
  await routeStats(page, { failVenue: 7 });
  await page.goto("/winning-technique?tab=technique");
  await page.getByRole("button", { name: "全会場を並べる" }).click();
  await expect(page.locator(".wt-av .inline-fetch-error")).toBeVisible();
  await expect(page.locator(".wt-av .recharts-bar-rectangle")).toHaveCount(0);
});
