// 枠別情報タブ「逃がし率（2号艇の選手）」（オーナー 2026-11-25。題は 2026-11-26 に短い形に）
import { test, expect } from "./fixtures.js";
import { stubRacerScopedRuns, runDates } from "./racer-scoped-stub.js";

const RACE = "/race/2026-09-27-02-11";

// 進入2コースで走った走（逃げられた・逃げられていない）と、ほかのコースの走（数えない）
function runs({ nigashi = 0, other2 = 0, otherCourse = 0 }) {
  const kinds = [
    // 自分は2コース、勝ったのは1コースの艇（艇番2）で決まり手は逃げ
    ...Array(nigashi).fill({ course: 2, rank1: 2, technique: "逃げ" }),
    ...Array(other2).fill({ course: 2, rank1: 1, technique: "差し" }),
    ...Array(otherCourse).fill({ course: 3, rank1: 2, technique: "逃げ" }),
  ];
  const dates = runDates(kinds.length);
  return kinds.map((k, i) => ({ ...k, date: dates[i], venue: 5 }));
}

// 全国の基準（会場ごとの行）。2会場を走数で重み付けて 52% になる
const BASELINE_ROWS = [
  { venue_code: 1, runs: 1000, nigashi_rate: 50.0, window_start: "2025-12-03", window_end: "2026-09-26" },
  { venue_code: 2, runs: 1000, nigashi_rate: 54.0, window_start: "2025-12-02", window_end: "2026-09-26" },
];

async function open(page, { baselineFails = false } = {}) {
  await page.route("**/rest/v1/venue_course_technique_baseline?*", (route) =>
    baselineFails
      ? route.fulfill({ status: 500, json: { message: "boom" } })
      : route.fulfill({ json: BASELINE_ROWS }),
  );
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: /^枠別情報$/ }).click();
  return page.getByTestId("nigashi-card");
}

test("2号艇の進入2コースの走のうち、逃げで1着を取られた走を k/n と率で出し、全国の基準を1行添える 375px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 900 });
  // 2コース 17走（逃げられた 9）。3コースの逃げは数えない。率は30走未満でも出す
  await stubRacerScopedRuns(page, runs({ nigashi: 9, other2: 8, otherCourse: 5 }));
  const card = await open(page);
  await expect(card).toContainText("逃がし率（2号艇の選手）");
  // 行の名前は何の値かを言い切る（オーナー 12/9「全国の2コースの逃し率みたいに書いた方が親切」）。走数は % の左で、本人と全国の % の右端をそろえる（取りまとめ 12/9）
  await expect(card.locator(".course1-loss-row dt")).toHaveText([
    "楠将太郎の2コースの逃がし率",
    "全国の2コースの逃がし率",
  ]);
  // 本文は値・母数と全国の数字だけ（§14、オーナー 2026-12-09「作り直す」）。定義・期間・注は見出しの「?」へ
  await expect(card.getByTestId("nigashi-value")).toHaveText("17走中9走53%");
  await expect(card.getByTestId("nigashi-national")).toHaveText("2,000走52%");
  await expect(card).not.toContainText("1コースの艇に逃げで1着を取られた走の割合");
  await expect(card).not.toContainText("選手の特徴を表す値ではありません");
  await card.getByRole("button", { name: "用語の説明" }).click();
  const note = page.getByRole("note");
  await expect(note).toContainText("1コースの艇に逃げで1着を取られた走の割合");
  // 意味の段に向きの1文。過去の事実として書く（wording-editor 12/9。確かめた事の段の「特徴を表す値ではない」と食い違わない）
  await expect(note).toContainText(
    "高いほど、これまでの2コースの走で1号艇が逃げ切った割合が高かった",
  );
  await expect(note).toContainText("全国 2025/12/02〜2026/09/26");
  await expect(note).toContainText("選手の特徴を表す値ではありません");
  // 事実の記録なので「結果を保証しない」の断りは付けない（オーナー 2026-11-25）
  await expect(card).not.toContainText("保証");
  // 右の列に置く。決まり手傾向の節は外した（オーナー 2026-12-15）ので、この列はこのカードだけ。スマホでは逃げのカードの直後に来る
  await expect(page.locator(".race-split__side > [data-testid=nigashi-card]")).toHaveCount(1);
  await expect(card.locator("xpath=following-sibling::*")).toHaveCount(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
});

test("全国の基準の取得に失敗したら、選手の値は出したまま失敗を1行で出す（0% や空にしない）", async ({
  page,
}) => {
  await stubRacerScopedRuns(page, runs({ nigashi: 3, other2: 2 }));
  const card = await open(page, { baselineFails: true });
  await expect(card.getByTestId("nigashi-value")).toHaveText("5走中3走60%");
  await expect(card).toContainText("全国の値を読み込めませんでした。");
  await expect(card.getByTestId("nigashi-national")).toHaveCount(0);
});

test("進入2コースの走が無いときは、期間つきで「走った走はありません」と出す", async ({
  page,
}) => {
  await stubRacerScopedRuns(page, runs({ otherCourse: 4 }));
  const card = await open(page);
  await expect(card).toContainText("進入2コースで走った走はありません");
  await expect(card.getByTestId("nigashi-value")).toHaveCount(0);
});
