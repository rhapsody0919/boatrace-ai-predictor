/**
 * 画面幅（Playwright のプロジェクト）だけで決まる skip の印（BOA-929）。
 *
 * 録画の撮り直しの採用（scripts/maintenance/e2e-recording.js judge）は「skip が現行の録画より
 * 増えていない」を条件にする。見たいのは、発走前のレースが少ない日に撮ったせいで増える
 * データ依存の skip。画面幅だけで決まる skip（例: 「1440pxで確認」）はどの日に撮っても同じ数で、
 * テストを足すたびに増える。区別しないと、現行の録画（skip 0件）より増えたとして
 * 撮り直しを毎回止める（2026-10-24 の3回とも 28件で不採用）。
 *
 * 2026-12-24: layout-* の skip は、同じ再生でほかの layout-* が同じテストを走らせていれば印が無くても数えない
 * （印の付け忘れで撮り直しが 12/05 から19日不採用。ADR-0077）。印が要るのは smoke の中の幅の skip。
 * 画面幅だけで決まる skip の理由はこの関数で包むと、読む人と judge の両方に分かる。
 * データ（本番の件数・発走前のレースの有無）で変わる skip には使わない。
 */
export const VIEWPORT_SKIP_PREFIX = "[画面幅] ";

export const viewportSkipReason = (reason) =>
  `${VIEWPORT_SKIP_PREFIX}${reason}`;
