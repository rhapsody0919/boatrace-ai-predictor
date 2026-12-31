/**
 * RaceBeforeInfoTab の「展示情報」表（6艇×指標）。
 * RaceBeforeInfoTab.jsx から移しただけ（出力は変えない）。
 */
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BOAT_COLORS } from "../../utils/colors";
import { splitRacerName } from "../../utils/racerName";
import { stickyTableHead } from "../../hooks/stickyTableHead.js";
import HorizontalScrollButtons from "../common/HorizontalScrollButtons";
import TermHintButton from "./TermHintButton";
import { chunks } from "./RaceBeforeInfoTabRows";
import { exhibitionGapToFastest, formatGapToFastest } from "../../pure/exhibitionGapToFastest.js";

const cellClass = (boat, best) =>
  `drt-cell ${best?.has(boat) ? "drt-best" : ""}`;

function TurnMarkLabel({ row }) {
  // 末尾の1文字・※・? を束ねて、※と? だけが2行目に落ちないようにする
  return (
    <>
      <span className="drt-label-full">{row.label.slice(0, -3)}</span>
      <span className="drt-label-short">{row.shortLabel.slice(0, -3)}</span>
      <span className="drt-turn-tail">
        <span className="drt-label-full">{row.label.slice(-3)}</span>
        <span className="drt-label-short">{row.shortLabel.slice(-3)}</span>
        <TermHintButton termKey={row.key} />
      </span>
    </>
  );
}

// 指標名の長い形と短い形（幅で CSS が片方だけ見せる）
function LabelText({ row }) {
  return (
    <>
      <span className="drt-label-full">{chunks(row.label)}</span>
      <span className="drt-label-short">{chunks(row.shortLabel)}</span>
    </>
  );
}

function PlainLabel({ row, deepLink, onLinkClick }) {
  return (
    <>
      {row.tab ? (
        <Link
          to={deepLink(row.tab)}
          className="drt-label-link"
          onClick={onLinkClick(row.tab)}
        >
          <LabelText row={row} />
          <span className="drt-link-arrow">›</span>
        </Link>
      ) : (
        <LabelText row={row} />
      )}
      <TermHintButton termKey={row.hintKey ?? row.key} />
      {row.periodNote && (
        <span
          className={`drt-label-note${row.periodNoteNarrowOnly ? " drt-label-note--narrow" : ""}`}
        >
          {row.periodNote}
        </span>
      )}
    </>
  );
}

function TableHead({ sortedPlayers }) {
  return (
    <thead>
      <tr>
        <th className="drt-label-th"></th>
        {sortedPlayers.map((p) => {
          const color = BOAT_COLORS[p.number] || {};
          return (
            <th
              key={p.number}
              className="drt-boat-th"
              data-surname={splitRacerName(p.name ?? "")[0]}
              style={{ background: color.bg, color: color.text }}
            >
              {p.number}
            </th>
          );
        })}
      </tr>
    </thead>
  );
}

// 行の名の下の札（事実のみ・1位だけ）は外した（plan.md §14、オーナー 2026-11-28: 説明は「?」の中へ）。
// 金枠の意味と、上位・下位で1着に差が出るかを確かめたかどうかは、各行の termHints（TermHintButton）に書く。
// 6艇の上位2・下位2の印（緑▲速い・赤▼遅い）と凡例は外した（plan.md §14、オーナー 2026-11-28 案A: 値だけ。
// 差の大きさは値の下の「一番速い艇との差」で見る（表の下の「6艇の位置」の図は外した。オーナー 2026-12-16 案A）。
// row.tiers の有無は差を出す行を選ぶのにだけ使う）
function GapToFastest({ entry }) {
  const { t } = useTranslation();
  if (!entry) return null;
  return (
    <span className="rbi-gap" data-testid="rbi-gap">
      {formatGapToFastest(entry) ?? t("beforeInfo.exhibitionFastestMark")}
    </span>
  );
}

function TableRow({ row, sortedPlayers, deepLink, onLinkClick }) {
  // 差を出すかは行の種類（tiers を持つ行）で決める。tiers の中身（上位・下位）は値が4艇以下だと空になるが、差は2艇から出せる（ファン評価 2026-12-16 の P3）
  const gaps = row.tiers ? exhibitionGapToFastest(row.values) : null;
  return (
    <tr>
      <td className={`drt-label-cell${row.wrapLabel ? " rbi-label-wrap" : ""}`}>
        {row.turnMark ? (
          <TurnMarkLabel row={row} />
        ) : (
          <PlainLabel row={row} deepLink={deepLink} onLinkClick={onLinkClick} />
        )}
      </td>
      {sortedPlayers.map((p) => (
        <td
          key={p.number}
          className={`${cellClass(p.number, row.best)} ${row.cellClass?.(p) ?? ""}`}
        >
          {row.render(p)}
          {/* 金の枠のセルは枠がそのまま一番速い印なので「最速」の字を重ねない（金が「最速の印」に見えないように。ファン評価 2026-12-16 の P2） */}
          {gaps && !(row.best?.has(p.number) && gaps.get(p.number)?.fastest) && (
            <GapToFastest entry={gaps.get(p.number)} />
          )}
        </td>
      ))}
    </tr>
  );
}

export default function RaceBeforeInfoTabTable({
  sortedPlayers,
  rows,
  detailScroll,
  scrollRef,
  deepLink,
  onLinkClick,
}) {
  return (
    /* 6艇×多指標の表は390pxだと5号艇までで切れ、**6号艇が存在しない
        ように見える**（2026-09-27、ファン視点のレビューで実測）。
        切れていることが分かる手がかりを出す */
    <div
      className={`hscroll-hint${detailScroll.hasMore ? " has-more" : ""}`}
      ref={stickyTableHead}
    >
      <HorizontalScrollButtons
        hasMore={detailScroll.hasMore}
        hasLess={detailScroll.hasLess}
        onMore={detailScroll.scrollRight}
        onLess={detailScroll.scrollLeft}
      />
      <div
        className="drt-table-wrapper"
        ref={scrollRef}
        onScroll={detailScroll.update}
      >
        <table className="drt-table">
          <TableHead sortedPlayers={sortedPlayers} />
          <tbody>
            {rows.map((row) => (
              <TableRow
                key={row.key}
                row={row}
                sortedPlayers={sortedPlayers}
                deepLink={deepLink}
                onLinkClick={onLinkClick}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
