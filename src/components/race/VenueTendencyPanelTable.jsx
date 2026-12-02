/**
 * VenueTendencyPanelTable - VenueTendencyPanel の表（4指標×6艇）
 * 件数は全て「N件中n件」の形（母数 N は小さい灰の字）。母数が LOW_SAMPLE_BELOW 件未満の値は
 * 灰の字にする（偶然でぶれやすい。以前は1位の件数が20未満のとき率を隠して「データ不足」だけを
 * 出していた。率のぶれは1位の件数でなく母数で決まる。オーナーのまとめC の承認 2026-12-02）。
 * 決まり手・負け方は1位の名前／率／N件中／n件。同数の1位は名前を全部並べ、率と件数は「各」を付ける。
 * 発走率・展示転換は率と「N件中」（母数は走・展示最速になった艇の数）。
 */
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BOAT_COLORS } from "../../utils/colors";
import { translateTechnique } from "./raceIndicators";
import { trackEvent } from "../../utils/analytics";
import TermHintButton from "./TermHintButton";

// 母数がこれ未満の値は灰の字（docs/knowledge/number-wording.md の「30走未満」と同じ線。目安、根拠なし）
export const LOW_SAMPLE_BELOW = 30;
const BOATS = [1, 2, 3, 4, 5, 6];

// 並びは取得側で percentage の降順。先頭と同じ件数の技を全部1位として返す
function pickTopTechniques(entry) {
  const list = entry?.techniques ?? [];
  if (list.length === 0) return [];
  return list.filter((x) => x.count === list[0].count);
}

// 「まくり差し」は「まくり」と「差し」の間で折れるようにする（狭い列で語の途中で割れないため）。同数の1位のセルでは使わない
// （名前を1行ずつ並べるので、折れると別の技に読める）
const breakable = (name) => name.replace("まくり差し", "まくり\u200b差し");

const lowClass = (total) =>
  Number.isFinite(total) && total < LOW_SAMPLE_BELOW ? " is-low-sample" : "";

function TotalLine({ total }) {
  const { t } = useTranslation();
  if (!Number.isFinite(total)) return null;
  return (
    <span className="vtp-n vtp-total">{t("venueTendency.sampleTotal", { n: total })}</span>
  );
}

function CategoryCell({ byBoat, boat }) {
  const { t } = useTranslation();
  const entry = byBoat[boat];
  const tops = pickTopTechniques(entry);
  if (tops.length === 0) return <span className="vtp-empty">—</span>;
  const tie = tops.length > 1;
  const percent = Math.round(tops[0].percentage);
  return (
    <span className={`vtp-value${lowClass(entry.total_races)}`}>
      <span className={`vtp-main${tie ? " is-tie" : ""}`}>
        {tops.map((x, i) => (
          <span key={x.technique} className="vtp-name">
            {tie ? translateTechnique(t, x.technique) : breakable(translateTechnique(t, x.technique))}
            {tie && i < tops.length - 1 ? t("venueTendency.nameJoin") : ""}
          </span>
        ))}
        <span className="vtp-rate">
          {tie ? t("venueTendency.rateEach", { n: percent }) : `${percent}%`}
        </span>
      </span>
      <TotalLine total={entry.total_races} />
      <span className="vtp-n">
        {t(tie ? "venueTendency.sampleCountEach" : "venueTendency.sampleCount", {
          n: tops[0].count,
        })}
      </span>
    </span>
  );
}

function TopStartCell({ topStartByBoat, boat }) {
  const row = topStartByBoat.get(boat);
  if (!row || !row.race_count) return <span className="vtp-empty">—</span>;
  return (
    <span className={`vtp-value${lowClass(row.race_count)}`}>
      <span className="vtp-main">
        <span className="vtp-rate">{Math.round(row.top_start_rate)}%</span>
      </span>
      <TotalLine total={row.race_count} />
    </span>
  );
}

function ExhibitionTopCell({ exhibitionTopByBoat, boat }) {
  const row = exhibitionTopByBoat.get(boat);
  if (!row || !row.fastest_count) return <span className="vtp-empty">—</span>;
  return (
    <span className={`vtp-value${lowClass(row.fastest_count)}`}>
      <span className="vtp-main">
        <span className="vtp-rate">
          {Math.round(row.win_rate_when_fastest)}%
        </span>
      </span>
      <TotalLine total={row.fastest_count} />
    </span>
  );
}

function LabelLink({ to, className, tab, fullKey, shortKey }) {
  const { t } = useTranslation();
  return (
    <Link
      to={to}
      className={className}
      onClick={() =>
        trackEvent("deep_link_click", {
          tab,
          link_source: "venue_tendency_panel",
        })
      }
    >
      <span className="vtp-label-full">{t(fullKey)}</span>
      <span className="vtp-label-short">{t(shortKey)}</span>
    </Link>
  );
}

function TendencyRow({
  deepLink,
  tab,
  fullKey,
  shortKey,
  hintKey,
  extra,
  renderCell,
}) {
  return (
    <tr>
      <td className="vtp-label-cell">
        <LabelLink
          to={deepLink(tab)}
          className="vtp-label-link"
          tab={tab}
          fullKey={fullKey}
          shortKey={shortKey}
        />
        {extra}
        <TermHintButton termKey={hintKey} />
      </td>
      {BOATS.map((boat) => (
        <td key={boat} className="vtp-cell">
          {renderCell(boat)}
        </td>
      ))}
    </tr>
  );
}

function TendencyHead() {
  const { t } = useTranslation();
  return (
    <thead>
      <tr>
        <th className="vtp-label-th"></th>
        {BOATS.map((boat) => {
          const color = BOAT_COLORS[boat] || {};
          return (
            <th
              key={boat}
              className="vtp-boat-th"
              style={{ background: color.bg, color: color.text }}
            >
              {t("venueTendency.boatLabel", { n: boat })}
            </th>
          );
        })}
      </tr>
    </thead>
  );
}

export default function VenueTendencyPanelTable({
  venueCode,
  raceId,
  techniqueByBoat,
  losingByBoat,
  topStartByBoat,
  exhibitionTopByBoat,
}) {
  const deepLink = (tab) =>
    venueCode && raceId
      ? `/winning-technique?venue_code=${venueCode}&race_id=${raceId}&tab=${tab}`
      : `/winning-technique?venue_code=${venueCode}&tab=${tab}`;

  const nigeLink = (
    <LabelLink
      to={deepLink("nige")}
      className="vtp-nige-link"
      tab="nige"
      fullKey="venueTendency.nigeLink"
      shortKey="venueTendency.nigeLinkShort"
    />
  );

  return (
    <div className="vtp-table-wrapper">
      <table className="vtp-table">
        <TendencyHead />
        <tbody>
          <TendencyRow
            deepLink={deepLink}
            tab="technique"
            fullKey="venueTendency.rowTechnique"
            shortKey="venueTendency.rowTechniqueShort"
            hintKey="venueTendencyTechnique"
            extra={nigeLink}
            renderCell={(boat) => (
              <CategoryCell byBoat={techniqueByBoat} boat={boat} />
            )}
          />
          <TendencyRow
            deepLink={deepLink}
            tab="topstart"
            fullKey="venueTendency.rowTopStart"
            shortKey="venueTendency.rowTopStartShort"
            hintKey="venueTendencyTopStart"
            renderCell={(boat) => (
              <TopStartCell topStartByBoat={topStartByBoat} boat={boat} />
            )}
          />
          <TendencyRow
            deepLink={deepLink}
            tab="losing"
            fullKey="venueTendency.rowLosing"
            shortKey="venueTendency.rowLosingShort"
            hintKey="venueTendencyLosing"
            renderCell={(boat) => (
              <CategoryCell byBoat={losingByBoat} boat={boat} />
            )}
          />
          <TendencyRow
            deepLink={deepLink}
            tab="extime"
            fullKey="venueTendency.rowExhibitionTop"
            shortKey="venueTendency.rowExhibitionTopShort"
            hintKey="venueTendencyExhibitionTop"
            renderCell={(boat) => (
              <ExhibitionTopCell
                exhibitionTopByBoat={exhibitionTopByBoat}
                boat={boat}
              />
            )}
          />
        </tbody>
      </table>
    </div>
  );
}
