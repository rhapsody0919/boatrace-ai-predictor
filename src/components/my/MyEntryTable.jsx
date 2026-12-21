import { useTranslation } from "react-i18next";
import DataRaceTable from "../race/DataRaceTable";
import InlineFetchError from "../InlineFetchError";
import TermHintButton from "../race/TermHintButton";
import { useDatePredictions } from "../../hooks/useDatePredictions";
import { entryRowRanks, visibleEntryRows } from "../../pure/myEntryRows.js";
import { parseRaceId } from "../../pure/raceId.js";
import "./MyEntryTable.css";

/**
 * /my のレースボードの部品「出走表」（design.md §8 の 4.、オーナー 2026-12-15・12-17）。中身はレース詳細のデータ出走表のまま
 * （DataRaceTable の mine。見出しと案内は部品の枠が持つ）で、選んだ行（item.indicators、myEntryRows.js）だけを描き、
 * 6艇の中の1〜3位を金の濃さ3段で塗る（/my だけの例外。レース詳細は今のまま、my-entry-rows/proposal.md §8）。
 * 6艇は出走表と同じ取り（useDatePredictions。レース詳細・今節の得点率の部品と鍵を共有）
 */

/** 1〜3位の印を足した行（色は CSS、読み上げは「1位」等の字） */
function withRanks(t, row) {
  const ranks = entryRowRanks(row);
  if (ranks.size === 0) return row;
  const rankOf = (p) => ranks.get(p.number);
  return {
    ...row,
    cellClass: (p) => [row.cellClass?.(p), rankOf(p) && `my-entry-rank-${rankOf(p)}`].filter(Boolean).join(" "),
    render: (p) => (
      <>
        {row.render(p)}
        {rankOf(p) && <span className="my-entry-table__sr">{t("myBoard.raceBody.entry.rank", { rank: rankOf(p) })}</span>}
      </>
    ),
  };
}

/** 色と枠の意味（表の上）。色の無い行・枠の決まりは「?」の中（レース詳細の見出しの「?」は mine で出ないため） */
function Legend() {
  const { t } = useTranslation();
  return (
    <p className="my-entry-table__legend">
      <span className="my-entry-table__legend-item">
        {[1, 2, 3].map((n) => <span key={n} className={`my-entry-table__swatch my-entry-rank-${n}`} aria-hidden="true" />)}
        {t("myBoard.raceBody.entry.legendRank")}
      </span>
      <span className="my-entry-table__legend-item">
        <span className="my-entry-table__swatch my-entry-table__swatch--ring" aria-hidden="true" />
        {t("myBoard.raceBody.entry.legendRing")}
        <TermHintButton termKey="myEntryTable" />
      </span>
    </p>
  );
}

export default function MyEntryTable({ raceId, item }) {
  const { t } = useTranslation();
  const parsed = parseRaceId(raceId);
  const { races, loading, error } = useDatePredictions(parsed?.date);
  const race = races.find((r) => r.raceId === raceId);
  // 出走表（6人の選手）の取得失敗。取り直しはページごと（useDatePredictions に取り直しは無い。今節の得点率の部品と同じ）
  if (error && !race) return <InlineFetchError onRetry={() => window.location.reload()} />;
  if (!race?.players?.length) {
    return (
      <p className={loading ? "my-part-loading" : "my-entry-table__empty"} aria-busy={loading || undefined}>
        {t(loading ? "myBoard.raceBody.entry.loading" : "myBoard.raceBody.entry.empty")}
      </p>
    );
  }
  return (
    <div className="my-entry-table">
      <Legend />
      <DataRaceTable mine raceId={raceId} venueCode={race.venueCode} prediction={{ allPlayers: race.players }}
        rowsFor={(rows) => visibleEntryRows(rows, item).map((row) => withRanks(t, row))} />
    </div>
  );
}
