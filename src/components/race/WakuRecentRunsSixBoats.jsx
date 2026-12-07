/**
 * WakuRecentRunsSixBoats - 6艇の「枠のコース（枠なり）で走った直近10走」の着順を1図に並べる（R-33）
 *
 * 今までは1艇ずつ、行を押すとその艇×そのコースの帯（RecentRunsBar）が出た。6艇を
 * 比べるには艇を6回替える必要があったので、着順の升を6行×10列に並べる。
 * 着順は点（升）だけで線で結ばない（data-scientist 11/26）。色は帯と同じ（rankClass）。
 * 升を押すと、その走の会場・R・種別を図の下に1行で出す（帯の RecentRunsDetail と同じ文）。
 * データは枠別タブが既に持つ6艇の走（scopedBefore）だけを使い、取得を足さない。
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { getCourseRecentRuns } from "../../pure/courseGridStats.js";
import BoatBadge from "./BoatBadge";
import { RecentRunsDetail, RecentRunsRankCell } from "./RecentRunsBarParts";
import "./WakuRecentRunsSixBoats.css";

const COUNT = 10;

// 行の右に、その艇の最も古い走の月日（10走が何日分かを見せる。plan §14 の期間）
const monthDay = (raceId) =>
  `${Number(raceId.slice(5, 7))}/${Number(raceId.slice(8, 10))}`;

// 6艇の行を組む（純関数）。足りない走は左を空けて、最新を右端にそろえる
function buildSixBoatRows(players, scopedBefore, { venueCode, now }) {
  return players.map((p) => {
    const records = p.racerId ? scopedBefore?.[p.racerId] : undefined;
    const runs = Array.isArray(records)
      ? getCourseRecentRuns(records, {
          venueCode,
          rowKey: "current",
          course: p.number,
          count: COUNT,
          now,
        })
      : records; // undefined＝取得中、null＝取得の失敗（RaceWakuInfoTab の約束）
    return { player: p, runs };
  });
}

function RunCell({ run, boat, selected, onSelect }) {
  if (!run) return <span className="wrrs-cell is-empty" aria-hidden="true" />;
  const isSelected = selected?.boat === boat && selected?.raceId === run.raceId;
  return (
    <RecentRunsRankCell
      r={run}
      // 選んだ走の印は共通の .ind-selected（M 規則3、design-system.md 決まり3）
      className={`wrrs-cell${isSelected ? " is-selected ind-selected" : ""}`}
      aria-pressed={isSelected}
      data-race-id={run.raceId}
      onClick={() => onSelect(isSelected ? null : { boat, raceId: run.raceId })}
    />
  );
}

function BoatRow({ t, row, selected, onSelect }) {
  const { player, runs } = row;
  const list = runs ?? [];
  const pad = Array.from({ length: Math.max(0, COUNT - list.length) });
  return (
    <div className="wrrs-row" data-boat={player.number}>
      <span className="wrrs-who">
        <BoatBadge n={player.number} size="sm" />
        <span className="wrrs-name" translate="no">
          {player.name?.replace(/\s+/g, "")}
        </span>
      </span>
      <span className="wrrs-cells">
        {!Array.isArray(runs) ? (
          <span className="wrrs-loading">
            {runs === undefined
              ? t("wakuInfo.loading")
              : `— ${t("wakuInfo.sixBoat.fetchError")}`}
          </span>
        ) : (
          <>
            {pad.map((_, i) => (
              <RunCell key={`pad-${i}`} run={null} />
            ))}
            {list.map((run) => (
              <RunCell
                key={run.raceId}
                run={run}
                boat={player.number}
                selected={selected}
                onSelect={onSelect}
              />
            ))}
          </>
        )}
      </span>
      <span className="wrrs-n">
        {list.length > 0 &&
          t("wakuInfo.sixBoatRecent.since", {
            date: monthDay(list[0].raceId),
          })}
      </span>
    </div>
  );
}

export default function WakuRecentRunsSixBoats({
  players,
  scopedBefore,
  venueCode,
  periodAnchor,
}) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState(null);
  const rows = buildSixBoatRows(players ?? [], scopedBefore, {
    venueCode,
    now: periodAnchor,
  });
  const selectedRun = selected
    ? rows
        .find((r) => r.player.number === selected.boat)
        ?.runs?.find((r) => r.raceId === selected.raceId)
    : null;
  return (
    <section className="rwit-card wrrs">
      <h3 className="rwit-card-title">{t("wakuInfo.sixBoatRecent.title")}</h3>
      <p className="rwit-card-sub">{t("wakuInfo.sixBoatRecent.sub")}</p>
      <div className="wrrs-axis" aria-hidden="true">
        <span />
        <span className="wrrs-axis-line">
          <span>{t("recentRuns.older")}</span>
          <span>{t("recentRuns.newer")}</span>
        </span>
        <span />
      </div>
      <div className="wrrs-grid">
        {rows.map((row) => (
          <BoatRow
            key={row.player.number}
            t={t}
            row={row}
            selected={selected}
            onSelect={setSelected}
          />
        ))}
      </div>
      {selectedRun ? (
        <div className="wrrs-detail">
          <BoatBadge n={selected.boat} size="sm" />
          <RecentRunsDetail selected={selectedRun} />
        </div>
      ) : (
        <p className="wrrs-hint">{t("wakuInfo.sixBoatRecent.hint")}</p>
      )}
    </section>
  );
}
