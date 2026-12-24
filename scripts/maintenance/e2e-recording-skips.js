/**
 * 撮り直しの採用で数えない skip（画面幅だけで決まる物）の判定（BOA-929、ADR-0077 §6）。
 * e2e-recording.js の judge が使う
 */
import { appendFileSync } from "node:fs";
import { VIEWPORT_SKIP_PREFIX } from "../../e2e/viewport-skip.js";
import { flattenTests, skipReasonOf } from "./check-e2e-skips.js";

const hasViewportMark = (test) =>
  test.status === "skipped" &&
  skipReasonOf(test).startsWith(VIEWPORT_SKIP_PREFIX.trim());

const isLayout = (test) => test.project.startsWith("layout-");

/**
 * 画面幅だけで決まる skip の判定を作る（どの日に撮っても同じ数になるので、数えない）。同じ再生で、同じテスト（ファイル＋題）が
 *   - layout-* の skip: ほかの layout-* のプロジェクトで走った（印は任意。印を求めていた間、12/05 から19日不採用。ADR-0077）
 *   - それ以外（smoke）の skip: 印（e2e/viewport-skip.js）があり、どこかのプロジェクトで走った
 * どの幅でも走っていなければ、印があっても数える（データ依存の条件に印を付けても、全幅で skip した日は数えに戻る）
 */
export function viewportSkipJudge(tests) {
  const key = (t) => `${t.file}\u0000${t.title}`;
  const ran = tests.filter((t) => t.status !== "skipped");
  const ranSomewhere = new Set(ran.map(key));
  const ranInLayout = new Set(ran.filter(isLayout).map(key));
  return (test) =>
    test.status === "skipped" &&
    ((isLayout(test) && ranInLayout.has(key(test))) ||
      (hasViewportMark(test) && ranSomewhere.has(key(test))));
}

/** 印が無いのに画面幅の skip として除いた物（黙って除かないよう、一覧を step summary に出す） */
export function unmarkedViewportSkips(report) {
  const tests = flattenTests(report);
  const isViewport = viewportSkipJudge(tests);
  return tests
    .filter((t) => isViewport(t) && !hasViewportMark(t))
    .map((t) => `${t.file} · ${t.title} [${t.project}] ${skipReasonOf(t)}`);
}

/** 画面幅の skip を除いた skip（採用の条件で数えるもの） */
export const dataSkips = (tests) => {
  const isViewport = viewportSkipJudge(tests);
  return tests.filter((t) => t.status === "skipped" && !isViewport(t));
};

/** 除いた一覧を step summary に足す（stdout は workflow が jq で読む JSON だけ） */
export function reportUnmarkedViewportSkips(report) {
  const excluded = unmarkedViewportSkips(report);
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (!summary || excluded.length === 0) return;
  appendFileSync(
    summary,
    `\n<details><summary>画面幅の skip として除いた印の無い ${excluded.length}件</summary>\n\n${excluded.map((x) => `- ${x}`).join("\n")}\n</details>\n`,
  );
}
