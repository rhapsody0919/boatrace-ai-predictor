// i18n-allow-file: 水神祭の部品は ja だけ（足す板が ja 以外では組ごと出さない。新しい部品は ja 専用、オーナー 2026-11-06）
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useLocalizedPath } from "../../hooks/useLocalizedPath";
import InlineFetchError from "../InlineFetchError";
import TermHintButton from "../race/TermHintButton.jsx";
import { getSuijinsaiWeek } from "../../services/racerQueries14.js";
import { getNowHHMMJST, getTodayJST } from "../../utils/dateUtils";
import { suijinsaiAsOf } from "../../pure/suijinsai.js";
import "./MySuijinsai.css";

/**
 * /my の部品「この1週間に水神祭を迎えた新人」。デビュー後の初1着（公式の着順が1）を、昨日までの7日分、祝う形で出す。
 * 数字は本人の事実だけ。舟券・払戻・予想の話と、ほかの選手を下げる読みは入れない（オーナー 2026-12-10・12）。
 * 画面に絵文字は使わない（オーナー 2026-12-22）。結果の反映は翌朝（朝のジョブが書く rookie_milestones）。何走目かは次の PR（公式の出走回数にそろえてから）
 */
const HINT =
  "水神祭は、選手がデビューして初めて1着になったときの呼び名です。公式の用語ではなく、ここではデビュー後の初1着を出しています。対象は、デビューから2年以内の新人です。結果は翌朝に反映します。";

function useSuijinsaiWeek() {
  const [state, setState] = useState({ status: "loading" });
  useEffect(() => {
    let alive = true;
    getSuijinsaiWeek(suijinsaiAsOf(getTodayJST(), getNowHHMMJST()))
      .then((data) => alive && setState({ status: "ok", ...data }))
      .catch((error) => {
        console.error("水神祭の新人を読み込めませんでした:", error);
        if (alive) setState({ status: "error" });
      });
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

const mmdd = (ymd) => `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8, 10))}`;

/** 「4号艇・4コースから、まくりで1着」「4号艇・4コースで1着」。取れた分だけ並べ、「〜で1着」は行をまたいで割らない */
function WinPhrase({ row }) {
  const from = [row.boat != null && `${row.boat}号艇`, row.course != null && `${row.course}コース`].filter(Boolean).join("・");
  const tail = `${row.technique ? `${row.technique}で` : ""}1着`;
  const joint = row.technique ? "から、" : "で";
  return (
    <span className="my-suijinsai__win">
      {from && `${from}${joint}`}
      <span className="my-suijinsai__nowrap">{from && !row.technique ? "1着" : tail}</span>
    </span>
  );
}

function Row({ row }) {
  const { t } = useTranslation();
  const localize = useLocalizedPath();
  return (
    <li className="my-suijinsai__row">
      <p className="my-suijinsai__who">
        <span className="my-suijinsai__no">{row.racerId}</span>
        <Link className="my-suijinsai__name" translate="no" to={localize(`/racer/${row.racerId}`)}>
          {row.name ?? "選手名不明"}
        </Link>
        <span className="my-suijinsai__meta">{[row.period, row.branch && `${row.branch}支部`].filter(Boolean).join("・")}</span>
      </p>
      <p className="my-suijinsai__race">
        <span className="my-suijinsai__date">{mmdd(row.date)}</span>{" "}
        <Link to={localize(`/race/${row.raceId}?tab=result`)}>
          {row.venueCode ? t(`venues.${row.venueCode}`) : "会場不明"} {row.raceNumber != null ? `${row.raceNumber}R` : ""}
        </Link>
        <WinPhrase row={row} />
      </p>
    </li>
  );
}

export function MySuijinsaiPart() {
  const state = useSuijinsaiWeek();
  if (state.status === "loading") return <div className="my-part-loading" aria-hidden="true" />;
  if (state.status === "error") return <InlineFetchError message="水神祭の新人を読み込めませんでした" />;
  const { window: span, rows, latest } = state;
  return (
    <div className="my-suijinsai" data-testid="my-suijinsai">
      <p className="my-suijinsai__sub">
        デビューして初めて1着になること（水神祭）。デビュー2年以内の新人が対象。{" "}
        <span className="my-suijinsai__nowrap">
          {mmdd(span.from)}〜{mmdd(span.to)}の結果
        </span>
        <TermHintButton termKey="suijinsaiReading" explanation={HINT} />
      </p>
      {rows.length > 0 ? (
        <>
          <p className="my-suijinsai__cheer">おめでとうございます</p>
          <ul className="my-suijinsai__list" data-testid="my-suijinsai-list">
            {rows.map((r) => (
              <Row key={r.raceId + r.racerId} row={r} />
            ))}
          </ul>
        </>
      ) : (
        <>
          <p className="my-suijinsai__empty" data-testid="my-suijinsai-empty">
            この1週間は、水神祭を迎えた新人はいません。
          </p>
          {latest && (
            <div className="my-suijinsai__latest" data-testid="my-suijinsai-latest">
              <p className="my-suijinsai__latest-title">いちばん最近の水神祭</p>
              <ul className="my-suijinsai__list">
                <Row row={latest} />
              </ul>
            </div>
          )}
        </>
      )}
      <p className="my-suijinsai__foot">今日の分は明日の朝に載ります。着順は公式の結果のとおりです。</p>
    </div>
  );
}
