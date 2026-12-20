import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import InlineFetchError from "../InlineFetchError";
import TermHintButton from "../race/TermHintButton";
import { getTodaysVenueTrend } from "../../services/venueQueries5.js";
import { MIN_DONE } from "../../pure/venueTrendToday.js";
import { VENUE_SUMMARY_STATS } from "../../data/venueSummaryStats";
import { venueSummaryPeriod } from "../../utils/venueSummary";
import { trackEvent } from "../../utils/analytics";
import "./MyVenueTrendToday.css";

/**
 * /my の今日のボードの部品「今日の会場の傾向」（my.venueTrendToday、design.md §8 の9）。
 * 開催場ごとに、確定 n/総R・今日の1号艇の1着・直近1年の1コースの1着率との差・万舟率を出す。
 * 色で良し悪しは言わない（差は符号つきのポイントだけ。「いつも」とも書かない）。件数（6R中4R）を主に出し、率は小さい灰の字で添える
 */

const pct = (n) => (n === null ? "—" : `${n.toFixed(1)}%`);
const signed = (n) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n).toFixed(1)}`;

/** 件数（value）を主に、率（rate）は小さい灰の字で添える。1日の会場は常に30R未満なので率は主にしない（取りまとめ 12/20） */
function Cell({ label, value, rate, sub }) {
  return (
    <div className="my-vtrend__cell">
      <dt>{label}</dt>
      <dd>
        <b>{value}</b>
        {rate && <span className="my-vtrend__rate">{rate}</span>}
        {sub && <span>{sub}</span>}
      </dd>
    </div>
  );
}

function VenueRow({ row }) {
  const { t } = useTranslation();
  const none = row.done === 0;
  const diffSub =
    row.diff !== null
      ? t("myBoard.venueTrend.diff", { diff: signed(row.diff) })
      : t("myBoard.venueTrend.diffWait", { min: MIN_DONE });
  return (
    <li className="my-vtrend__row">
      <div className="my-vtrend__head">
        <Link
          to={`/venue/${row.venueCode}`}
          className="my-vtrend__venue"
          translate="no"
          onClick={() => trackEvent("my_part_click", { part_type: "my.venueTrendToday" })}
        >
          {t(`venues.${row.venueCode}`)}
        </Link>
        <span className="my-vtrend__done">{t("myBoard.venueTrend.done", { done: row.done, total: row.total })}</span>
      </div>
      <dl className="my-vtrend__cells">
        <Cell
          label={t("myBoard.venueTrend.boat1")}
          value={none ? "—" : t("myBoard.venueTrend.frac", { n: row.boat1Wins, done: row.done })}
          rate={none ? null : pct(row.boat1Rate)}
          sub={none ? t("myBoard.venueTrend.wait") : null}
        />
        <Cell
          label={t("myBoard.venueTrend.base")}
          value={pct(row.baseRate)}
          sub={t("myBoard.venueTrend.baseSub")}
        />
        <Cell
          label={t("myBoard.venueTrend.manshu")}
          value={row.payoutCount === 0 ? "—" : t("myBoard.venueTrend.frac", { n: row.manshuCount, done: row.payoutCount })}
          rate={row.payoutCount === 0 ? null : pct(row.manshuRate)}
          sub={row.payoutCount === 0 ? t("myBoard.venueTrend.wait") : null}
        />
      </dl>
      {!none && <p className="my-vtrend__diff">{diffSub}</p>}
    </li>
  );
}

/** 取りを1回して { status: loading|ready|failed, data, retry } を返す（getTodaysVenueTrend は withCache が同じ鍵をまとめる） */
function useTrend() {
  const [state, setState] = useState({ status: "loading", data: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    getTodaysVenueTrend().then(
      (data) => alive && setState({ status: "ready", data }),
      (error) => {
        console.error("今日の会場の傾向の取得に失敗:", error);
        if (alive) setState({ status: "failed", data: null });
      },
    );
    return () => {
      alive = false;
    };
  }, [attempt]);
  const retry = () => {
    setState({ status: "loading", data: null });
    setAttempt((n) => n + 1);
  };
  return { ...state, retry };
}

export default function MyVenueTrendTodayPart() {
  const { t } = useTranslation();
  const { status, data, retry } = useTrend();
  if (status === "failed") return <InlineFetchError onRetry={retry} />;
  if (status === "loading") return <div className="my-part-loading" aria-hidden="true" />;
  if (!data?.length) return <p className="my-part-zero">{t("myBoard.zero.venueTrendToday")}</p>;
  const period = venueSummaryPeriod(VENUE_SUMMARY_STATS);
  return (
    <div className="my-vtrend">
      <p className="my-vtrend__note">
        {t("myBoard.venueTrend.note", { from: period.from, to: period.to })}
        <TermHintButton termKey="myVenueTrendToday" />
      </p>
      <ul className="my-vtrend__list">
        {data.map((row) => (
          <VenueRow key={row.venueCode} row={row} />
        ))}
      </ul>
    </div>
  );
}
