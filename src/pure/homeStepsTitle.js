// i18n-allow-file: トップの手順の見出しは ja のときだけ出す（ボット向け HTML の dataGuide が出るのも ja だけ）
/**
 * 「レースを開いたら、この2つで確かめる」の手順の一覧の見出し（2026-12-16）。ja だけ。
 * 手順の箱が、横に並んだ札2枚と同じ見た目で3枚目の札に読めたため、何の一覧かを言う（ファン評価 2026-12-16）。
 * 見出しは h タグにせず段落に置く（トップの見出しの並びは verify-bot-page-function が固定している）。
 * 人の画面（HomeAiIntro）とボット向け HTML（botPageHtml.js）が同じ定数を使う。
 */
export const HOME_STEPS_TITLE = "この2つの開き方";
