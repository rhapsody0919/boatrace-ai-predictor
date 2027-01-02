/**
 * 中止・欠場で一覧から外した 5号艇・6号艇アラートの断り（/today と AI予想ページで同じ書き方）
 */
// i18n-allow-file: ja だけ（呼び出し側が ja のときだけ描く）
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import InlineFetchError from "../InlineFetchError";

const SHOWN = 3;

function Line({ head, items }) {
  const { t } = useTranslation();
  if (items.length === 0) return null;
  const names = items.slice(0, SHOWN).map((a) => `${t(`venues.${a.venue_code}`)}${a.race_number}R ${a.boat}号艇`);
  if (items.length > SHOWN) names.push(`ほか ${items.length - SHOWN}件`);
  return (
    // 一覧の最後の罫線との間を空ける
    <p className="outer-alert__live-source" style={{ marginTop: "0.75rem" }}>
      {head} {items.length}件（
      {names.map((name, i) => (
        <Fragment key={name}>
          {i > 0 && "・"}
          <span className="outer-alert__nw">{name}</span>
        </Fragment>
      ))}
      ）
    </p>
  );
}

/** 欠場の読みだけが失敗した時は、一覧は残してそう書く */
export default function OuterAlertDroppedNote({ dropped, cancelled = 0, failed = false }) {
  return (
    <>
      {failed && <InlineFetchError message="欠場の情報を読み込めませんでした" />}
      {cancelled > 0 && <p className="outer-alert__live-source" style={{ marginTop: "0.75rem" }}>中止で外したアラート {cancelled}件</p>}
      <Line head="欠場で外したアラート" items={dropped?.own ?? []} />
      <Line head="ほかの艇の欠場で外したアラート" items={dropped?.race ?? []} />
    </>
  );
}
