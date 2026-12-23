import { formatPercent } from "../../utils/formatters";
import TermHintButton from "../race/TermHintButton";
import { racerAllPeriodLabel } from "../../pure/racerHistoryWindow.js";
import { RACE_PAGE_FROM } from "../../utils/analogySimilarDisplay.js";

// 選手ページの成績・調子（RacerPerformanceStats）の成績ブロック（会場・枠番の固定状況で4分岐、ADR-0063）と枠番別回収率

// 会場別/枠番別の一覧テーブル。行クリックでフィルタに反映する形が4箇所
// （会場別・枠番別の全体一覧、会場/枠番固定時のクロス集計2種）で共通のため
// 集約（BOA-159レビューで発見、component-reuse.md準拠）
function StatBreakdownTable({ headers, rows, translateNo }) {
  return (
    <div className="table-wrapper">
      <table
        className="racer-return-rate-table"
        translate={translateNo ? "no" : undefined}
      >
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header}>{header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.key}
              className="racer-vc-row-clickable"
              onClick={row.onClick}
            >
              {row.cells.map((cell, index) => (
                <td key={index}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const rateOrDash = (v) => (v !== null ? formatPercent(v) : "-");

// 全期間の札（初日は取得の窓と当サイトの記録の始まりの遅い方。直書きしない、period-units spec §5 の5）
const allPeriod = () => racerAllPeriodLabel({ recordFrom: RACE_PAGE_FROM, now: new Date() });

/** 会場別成績（両方未固定） */
export function VenueBreakdown({ t, vc, venueStats }) {
  return (
    <div className="racer-technique-profile">
      <h3>
        会場別成績（当地成績）
        {/* 期間は札で残し、日付と除いた物は「?」の頭へ（案B、オーナー 2026-11-30） */}
        <span className="period-tag">{allPeriod().tag}</span>
        <TermHintButton
          termKey="racerVenueBreakdown"
          period={`${allPeriod().since}・最大過去2年`}
        />
        <span className="h3-hint">会場名をクリックで絞り込み →</span>
      </h3>
      <StatBreakdownTable
        translateNo
        headers={["会場", "出走数", "1着率", "2連率", "3連率"]}
        rows={venueStats.map((row) => ({
          key: row.venue_code,
          onClick: () => vc.setVcVenue(String(row.venue_code)),
          cells: [
            t(`venues.${row.venue_code}`),
            row.total_races,
            rateOrDash(row.win_rate),
            rateOrDash(row.top2_rate),
            rateOrDash(row.top3_rate),
          ],
        }))}
      />
    </div>
  );
}

/** 枠番別成績（両方未固定、全会場計）。行の course は艇番（何号艇で出たか）で、進入コースではない */
export function BoatBreakdown({ vc, boatStats }) {
  return (
    <div className="racer-technique-profile">
      <h3>
        枠番別成績（当サイト集計・全会場計）
        <span className="period-tag">{allPeriod().tag}</span>
        <TermHintButton
          termKey="racerBoatBreakdown"
          period={`${allPeriod().since}・最大過去2年`}
        />
        <span className="h3-hint">枠番をクリックで絞り込み →</span>
      </h3>
      <p className="racer-vc-note">
        ※何号艇で出たかで分けた成績です。実際に入ったコースで分けた成績は、公式の期別成績がある選手なら上の「進入コース別成績（公式）」にあります
      </p>
      <StatBreakdownTable
        headers={["枠番", "出走数", "勝数", "1着率", "2連率", "3連率"]}
        rows={boatStats.map((row) => ({
          key: row.course,
          onClick: () => vc.setVcBoat(String(row.course)),
          cells: [
            row.course,
            row.total,
            row.wins,
            rateOrDash(row.winRate),
            rateOrDash(row.top2Rate),
            rateOrDash(row.top3Rate),
          ],
        }))}
      />
    </div>
  );
}

function NoRuns({ vcLabel }) {
  return (
    <p className="racer-stat-note">
      {vcLabel}: 該当する出走がありません（対象期間:
      {allPeriod().since}、最大過去2年）
    </p>
  );
}

/** 会場か枠番の片方だけ固定したときのクロス集計の表（無ければ注記） */
function CrossBreakdown({
  heading,
  hint,
  translateNo,
  headers,
  rows,
  vc,
  vcLabel,
}) {
  const { vcCrossData } = vc;
  return (
    <div className="racer-technique-profile">
      <h3>
        {heading} — {vcLabel}
        <span className="h3-hint">{hint}</span>
      </h3>
      {vcCrossData && vcCrossData.length > 0 ? (
        <StatBreakdownTable
          translateNo={translateNo}
          headers={headers}
          rows={rows}
        />
      ) : (
        <NoRuns vcLabel={vcLabel} />
      )}
    </div>
  );
}

const crossCells = (first, row) => [
  first,
  row.n,
  rateOrDash(row.winRate),
  rateOrDash(row.top2Rate),
  rateOrDash(row.top3Rate),
];

/** 会場だけ固定: その会場の枠番別成績 */
export function CrossBoatBreakdown({ vc, vcLabel }) {
  return (
    <CrossBreakdown
      heading="枠番別成績"
      hint="枠番をクリックでさらに絞り込み →"
      headers={["枠番", "出走数", "1着率", "2連率", "3連率"]}
      rows={(vc.vcCrossData ?? []).map((row) => ({
        key: row.key,
        onClick: () => vc.setVcBoat(String(row.key)),
        cells: crossCells(`${row.key}号艇`, row),
      }))}
      vc={vc}
      vcLabel={vcLabel}
    />
  );
}

/** 枠番だけ固定: その枠番の会場別成績 */
export function CrossVenueBreakdown({ t, vc, vcLabel }) {
  return (
    <CrossBreakdown
      heading="会場別成績"
      hint="会場をクリックでさらに絞り込み →"
      translateNo
      headers={["会場", "出走数", "1着率", "2連率", "3連率"]}
      rows={(vc.vcCrossData ?? []).map((row) => ({
        key: row.key,
        onClick: () => vc.setVcVenue(String(row.key)),
        cells: crossCells(t(`venues.${row.key}`, row.key), row),
      }))}
      vc={vc}
      vcLabel={vcLabel}
    />
  );
}

/** 会場・枠番を両方固定して、該当の出走が無いときの注記 */
export function BothFixedNoRuns({ vc, vcData, vcLabel }) {
  const show =
    vc.vcVenueFixed &&
    vc.vcBoatFixed &&
    !vc.vcHistoryLoading &&
    !vc.vcHistoryError &&
    vcData &&
    vcData.n === 0;
  return show ? <NoRuns vcLabel={vcLabel} /> : null;
}
