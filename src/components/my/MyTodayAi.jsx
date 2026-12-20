// i18n-allow-file: AI予想の節は ja だけ（元の画面と同じ。登録の PR が ja 以外では足す板に出さない）
import { OuterAlertTodayPart } from "../digest/OuterAlertSection";
import OuterRookieCard from "../digest/OuterRookieCard";
import "../digest/OuterAlertSection.css";
import "./MyAi.css";

/**
 * /my の今日のボードの AI予想の部品（my-candidates §4 D1・D3。AI予想は種類ごとに別の部品で、既定の並びには入れない）。
 * 中身は /today と同じ部品で、写しを作らない。見出しは部品の枠が持つので中の見出しは隠す。断りは部品ごとに添える（買い目・回収は出さない）
 */
const DISC = "過去の記録の数字で、今日の結果を保証するものではありません。舟券の投票は、日本国内に住む20歳以上の方だけができます。";

/** D1: 外枠が絡みやすいレース（5号艇・6号艇アラート）。今日全体の一覧 */
export function MyTodayOuterAlertPart() {
  return (
    <div className="my-ai" data-testid="my-today-outer-alert">
      <OuterAlertTodayPart />
      <p className="my-ai__disc">{DISC}</p>
    </div>
  );
}

/** D3: 今日走る新人（締切の近い順に3人と、残りは畳む） */
export function MyTodayRookiePart() {
  return (
    <div className="my-ai" data-testid="my-today-rookie">
      <div className="outer-alert">
        <OuterRookieCard compact={false} />
      </div>
      <p className="my-ai__disc">{DISC}</p>
    </div>
  );
}
