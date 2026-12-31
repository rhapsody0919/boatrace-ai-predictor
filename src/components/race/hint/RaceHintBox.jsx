import { useTranslation } from "react-i18next";
import LazyChart from "../../LazyChart";
import "./RaceHintBox.css";

// 中身は後から読む（レース詳細の最初の塊を増やさない）
const loadBody = () => import("./RaceHintBody");

// i18n-allow-start: 欄は日本語の画面だけに出す
// 読み込みの間は、見出しを先に出して2枚の時の高さを空けておく（下のタブが後から押し下げられないように）
const loading = (
  <section className="race-hint race-hint--loading" aria-busy="true">
    <h2 className="race-hint__title">龍神ヒント</h2>
    <p className="race-hint__sub">読み込み中</p>
  </section>
);

/**
 * 出走6艇の下の「龍神ヒント」（BOA-1814）。日本語の画面の、結果の出ていないレースだけ。
 * 集計に結果の後の走が入るので、終わったレースには出さない
 */
export default function RaceHintBox(props) {
  const { i18n } = useTranslation();
  const { prediction } = props;
  if (i18n.language !== "ja" || !prediction?.allPlayers?.length) return null;
  if (prediction.result?.finished) return null;
  return (
    <LazyChart
      key={props.raceId}
      load={loadBody}
      fallback={loading}
      loading={loading}
      message="龍神ヒントを読み込めませんでした"
      {...props}
    />
  );
}
// i18n-allow-end
