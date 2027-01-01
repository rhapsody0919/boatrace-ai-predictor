/**
 * 公開前の機能の表示切り替え。
 *
 * アナロジー・ファインダー（BOA-271）の寄与度の節は、master に入れたうえで公開までは隠す
 * （2026-10-02 ユーザー判断）。公開するときは ANALOGY_FINDER_PUBLIC を true にするだけでよい。
 * 思考アシスト（BOA-430）のページも同じ仕組み。2026-10-10 に公開した（THINKING_ASSIST_PUBLIC = true）。
 * イン崩れ注意度（BOA-822）も同じ仕組み。公開までは今の画面（展開予測・旧イン崩れ指数）のままで、?caution=1 で新しい画面に
 * 切り替わる。公開は IN_CAUTION_PUBLIC を true にする PR で、全画面を同時に切り替える（ユーザーの判断）。
 * 隠している間も、本番で内部確認できるように次のどちらかで表示できる:
 *   - URL にクエリ（?analogy=1 ／ ?assist=1）を付けて開く（端末に覚える。=0 で忘れる）
 *   - localStorage のキー（*_PREVIEW_KEY）を "1" にする
 * 隠している間は節を描かないので、寄与度の API も呼ばない（DB への問い合わせは無い）。
 * キーは boatai-user: 接頭辞（キャッシュの全削除で消えないユーザー保存の名前空間）。
 */
export const ANALOGY_FINDER_PUBLIC = true;
export const ANALOGY_FINDER_PREVIEW_KEY = "boatai-user:analogy-finder-preview";

export const THINKING_ASSIST_PUBLIC = true;
export const THINKING_ASSIST_PREVIEW_KEY =
  "boatai-user:thinking-assist-preview";

// 定数はボット向け HTML のモデルも読むので inCautionPublic.js に置く
import { IN_CAUTION_PUBLIC } from "./inCautionPublic.js";
export { IN_CAUTION_PUBLIC };
export const IN_CAUTION_PREVIEW_KEY = "boatai-user:in-caution-preview";

// /my マイボード（docs/design/my-dashboard/plan.md §6）。false の間は入口を出さず、出し分け my_arm の組も作らない。
// 公開の PR（T6）で true にし、MY_ARM_UNTIL に公開の日から28日目（JST の YYYY-MM-DD）を入れる（src/pure/myArm.js）
// 2026-12-24 に公開（T6）。MY_ARM_UNTIL は公開の日の28日後（JST）
export const MY_DASHBOARD_PUBLIC = true;
export const MY_ARM_UNTIL = "2027-01-21";

// 5号艇・6号艇アラートと AI予想（docs/design/outer-boats-alert/plan.md §9）。2026-12-12 の初日の朝の値を照らした後に公開した
// （オーナー 2026-12-12「先に公開して良い」）。戻すときは false にするだけ（?outer=1 の内部確認は残る）
export const OUTER_ALERT_PUBLIC = true;
export const OUTER_ALERT_PREVIEW_KEY = "boatai-user:outer-alert-preview";

// 展示の後に計算し直した AI 予想（outer_alert_live）を画面に出すか（ADR-0117「画面」）。anon の読み取りの権限
// （マイグレーション 248）が本番に当たっていることが前提。戻すときは false にするだけ（?outer_live=1 の内部確認は残る）。
// OUTER_ALERT_LIVE_FROM より前のレースは今のまま（締切の時に出していた値を残す）
export const OUTER_ALERT_LIVE_PUBLIC = true;
// 本番に出る日の翌日以降の日付にする（出る前の締切のレースに、後から展示後の値を出さない）
export const OUTER_ALERT_LIVE_FROM = "2027-01-03";
// 内部確認（?outer_live=1）だけは、公開の前の開催中のレースも見られるようにする（公開していない人には効かない）
const OUTER_ALERT_LIVE_PREVIEW_FROM = "2026-12-25";
export const OUTER_ALERT_LIVE_PREVIEW_KEY = "boatai-user:outer-alert-live-preview";

export function isOuterAlertLiveEnabled(raceId) {
  const preview = readPreviewFlag("outer_live", OUTER_ALERT_LIVE_PREVIEW_KEY);
  const from = preview ? OUTER_ALERT_LIVE_PREVIEW_FROM : OUTER_ALERT_LIVE_FROM;
  return (OUTER_ALERT_LIVE_PUBLIC || preview) && String(raceId).slice(0, 10) >= from;
}

// 「人気と実際の勝ち数」（出走表の下の2行と選手ページの札。docs/design/racer-popularity-record/）。集計の Cron を動かして
// 行がそろうまで false。内部確認は ?popularity=1
export const RACER_POPULARITY_PUBLIC = false;
export const RACER_POPULARITY_PREVIEW_KEY = "boatai-user:racer-popularity-preview";
export function isRacerPopularityEnabled() {
  const preview = readPreviewFlag("popularity", RACER_POPULARITY_PREVIEW_KEY);
  return RACER_POPULARITY_PUBLIC || preview;
}

/** URL のクエリ queryName（"1" で覚える・"0" で忘れる）と localStorage の storageKey で、内部確認の印を読む */
function readPreviewFlag(queryName, storageKey) {
  try {
    const param = new URLSearchParams(window.location.search).get(queryName);
    if (param === "1") localStorage.setItem(storageKey, "1");
    if (param === "0") localStorage.removeItem(storageKey);
    return localStorage.getItem(storageKey) === "1";
  } catch {
    // localStorage が使えない環境（プライベートモード等）では、URL の指定だけで判定する
    try {
      return new URLSearchParams(window.location.search).get(queryName) === "1";
    } catch {
      return false;
    }
  }
}

export function isAnalogyFinderEnabled() {
  // 公開後も ?analogy=1/0 の印は読んで覚える（フラグを戻したとき、すぐ内部確認に切り替えられるように）
  const preview = readPreviewFlag("analogy", ANALOGY_FINDER_PREVIEW_KEY);
  return ANALOGY_FINDER_PUBLIC || preview;
}

export function isThinkingAssistEnabled() {
  return (
    THINKING_ASSIST_PUBLIC ||
    readPreviewFlag("assist", THINKING_ASSIST_PREVIEW_KEY)
  );
}

export function isInCautionEnabled() {
  return (
    IN_CAUTION_PUBLIC || readPreviewFlag("caution", IN_CAUTION_PREVIEW_KEY)
  );
}

export function isOuterAlertEnabled() {
  return OUTER_ALERT_PUBLIC || readPreviewFlag("outer", OUTER_ALERT_PREVIEW_KEY);
}

// レース詳細のタブ名を「イン崩れ」から「AI予想」に替えるか（モック版15）。中身の公開（OUTER_ALERT_PUBLIC）と分けた:
// タブを名で押す既存の e2e を data-tab-id へ移した（#4939・#4940）後に true にした（2026-12-16）。ja だけ（PredictionPanelTabs.jsx）
export const OUTER_ALERT_TAB_LABEL_PUBLIC = true;
export function isOuterAlertTabLabelEnabled() {
  return OUTER_ALERT_TAB_LABEL_PUBLIC || readPreviewFlag("outer", OUTER_ALERT_PREVIEW_KEY);
}
