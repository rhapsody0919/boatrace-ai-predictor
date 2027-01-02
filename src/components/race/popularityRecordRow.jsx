/**
 * データ出走表のいちばん下の2行「人気と実際」（1着・3着内。オーナー承認 2027-01-01）。値・走数・期間だけを出し、
 * 差の数字・▲▼・良し悪しの色は付けない。設計: docs/design/racer-popularity-record/design.md
 */
import { useTranslation } from "react-i18next";
import InlineFetchError from "../InlineFetchError";
import { useRacerPopularityRecord } from "../../hooks/useRacerPopularityRecord.js";
import { hasPopularityPeriod } from "../../pure/racerPopularityPeriod.js";
import { POPULARITY_ROW_HINTS, longPeriod, shortPeriod } from "../../pure/racerPopularityView.js";
import "./popularityRecordRow.css";

// 左の項目名の下の補足。375px の列では「なら」を落とさず2行に割る
const expectedNote = (
  <>
    {/* i18n-allow: 日本語の画面だけで描く */}
    <span className="drt-label-full">(人気どおりなら)</span>
    <span className="drt-label-short">
      {/* i18n-allow: 日本語の画面だけで描く */}
      ( )は人気
      <br />
      {/* i18n-allow: 日本語の画面だけで描く */}
      どおりなら
    </span>
  </>
);

/**
 * 出走表に足す行と、読めない・集計前の帯（2つは分けて出す）。旗が切の間と、期間の外（集計の始まりより前）のレースは
 * 何も読まず何も出さない。レース詳細の日本語の画面だけ（/my には出さない）。レースの日の前日までを足す
 */
export function usePopularityRows({ players, raceId, mine }) {
  const { i18n } = useTranslation();
  const date = raceId?.slice(0, 10);
  const { view, failed, reload } = useRacerPopularityRecord(
    mine || i18n.language !== "ja" || !hasPopularityPeriod(date) ? [] : players.map((p) => p.racerId),
    date,
  );
  return {
    rows: buildPopularityRows(view),
    band: failed ? (
      <InlineFetchError message="人気と実際: 読み込めませんでした" onRetry={reload} />
    ) : (
      // i18n-allow: 日本語の画面だけで描く
      view?.counted === false && <p className="drt-note">人気と実際: 集計前</p>
    ),
  };
}

/** 値が無いとき（旗が切・読み込み中・読めない・集計の行が無い）は行を足さない */
function buildPopularityRows(view) {
  if (!view?.counted) return [];
  const row = ({ key, label, shortLabel, hint, note, actual, expected, withRuns }) => ({
    key,
    label,
    shortLabel,
    best: null,
    note: <span className="popularity-row-note">{note}</span>,
    // 「?」を名と同じ段に置く。終わりの日は 375px の列に出さないので「?」の頭に期間を出す
    wrapNote: true,
    hintPeriod: longPeriod(view),
    hintExplanation: hint,
    render: (p) => {
      const r = view.byRacer.get(Number(p.racerId));
      if (!r || r.runs === 0) return "—";
      return (
        <span className="drt-value popularity-row">
          <span>{r[actual]}</span>
          <span className="drt-sub drt-nige-national">({r[expected].toFixed(1)})</span>
          {/* i18n-allow: 日本語の画面だけで描く */}
          {withRuns && <span className="drt-sub">{r.runs}走</span>}
        </span>
      );
    },
  });
  const [from] = shortPeriod(view).split("〜");
  return [
    row({
      key: "popularityWin",
      label: "人気と実際（1着）",
      shortLabel: "1着数",
      hint: POPULARITY_ROW_HINTS.win,
      note: expectedNote,
      actual: "wins",
      expected: "winExp",
    }),
    row({
      key: "popularityTop3",
      label: "人気と実際（3着内）",
      shortLabel: "3着内数",
      hint: POPULARITY_ROW_HINTS.top3,
      note: (
        <>
          {expectedNote}
          <br />
          <span className="drt-label-full">{longPeriod(view)}</span>
          <span className="drt-label-short">{from}〜</span>
        </>
      ),
      actual: "top3",
      expected: "top3Exp",
      withRuns: true,
    }),
  ];
}
