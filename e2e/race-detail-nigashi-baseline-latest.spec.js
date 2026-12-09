// 逃がし率の全国の基準が、そのレースより後の走を含むとき（過去のレースを開いたとき）だけ「最新の集計で後の走も入る」と注記することを守る
// 基準の表（venue_course_technique_baseline）は毎朝、今日から見た期間で作り直すので、過去のレースでは後の走が混ざる。
// 表は替えず注記だけにする（E-23、db-draft §2 の推す案、オーナー 2026-12-09）
import { test, expect } from "./fixtures.js";
import { stubRacerScopedRuns, runDates } from "./racer-scoped-stub.js";

const RACE = "/race/2026-09-27-02-11";
const NOTE = "全国の値は最新の集計で、このレースより後の走も入っています。";

function runs() {
  const kinds = [
    ...Array(4).fill({ course: 2, rank1: 2, technique: "逃げ" }),
    ...Array(4).fill({ course: 2, rank1: 1, technique: "差し" }),
  ];
  const dates = runDates(kinds.length);
  return kinds.map((k, i) => ({ ...k, date: dates[i], venue: 5 }));
}

async function open(page, windowEnd) {
  await stubRacerScopedRuns(page, runs());
  await page.route("**/rest/v1/venue_course_technique_baseline?*", (route) =>
    route.fulfill({
      json: [
        {
          venue_code: 1,
          runs: 1000,
          nigashi_rate: 50.0,
          window_start: "2025-12-03",
          window_end: windowEnd,
        },
        {
          venue_code: 2,
          runs: 1000,
          nigashi_rate: 54.0,
          window_start: "2025-12-02",
          window_end: windowEnd,
        },
      ],
    }),
  );
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: /^枠別情報$/ }).click();
  const card = page.getByTestId("nigashi-card");
  await expect(card).toContainText("全国では、");
  return card;
}

test("基準の期間の終わりがレースの日より後なら、基準の行の下に最新の集計だと注記する", async ({
  page,
}) => {
  const card = await open(page, "2026-12-08");
  await expect(card).toContainText(
    "全国では、2025/12/02〜2026/12/08の2コースの走の52%",
  );
  await expect(card.getByTestId("nigashi-baseline-latest")).toHaveText(NOTE);
});

test("基準の期間の終わりがレースの日と同じでも、同じ日の後のレースが入るので注記する", async ({
  page,
}) => {
  const card = await open(page, "2026-09-27");
  await expect(card.getByTestId("nigashi-baseline-latest")).toHaveText(NOTE);
});

test("基準の期間がレースの前日までなら注記しない", async ({ page }) => {
  const card = await open(page, "2026-09-26");
  await expect(card.getByTestId("nigashi-baseline-latest")).toHaveCount(0);
  await expect(card).not.toContainText("このレースより後の走");
});
