/**
 * 展示後の予想のカードの6艇の表。1行目は名前・級・展示タイムの点の絵・秒、2行目は展示タイム順位（前々走・前走・今回）・まわり足・一周（半周ラップ）。
 * 点の絵の目盛りの幅はどのレースも同じ（右端がそのレースの1位）。
 */
// i18n-allow-file: AI予想の節は ja だけ
import BoatBadge from "./BoatBadge";
import { getBoatChipBackground } from "../../utils/colors";
import { rankText, say } from "../../pure/exhibitionStoryJa.js";

const SPAN_SEC = 0.3;
const word = (key, params) => say({ key, params });
/** まわり足・一周の列があるか */
const cellsClass = (measured) => `oalv-cells${measured ? " oalv-cells--measured" : ""}`;

/** 順位の字。「タイ」は小さくして、隣の列の順位との間を空ける */
function Rank({ rank, tied }) {
  const text = rankText({ rank, tied });
  if (!text.endsWith("タイ")) return text;
  return (
    <>
      {text.slice(0, -2)}
      <small className="oalv-tie">タイ</small>
    </>
  );
}

function BoatLine({ boat, min, measured, hasMawari, hasLap, hasPrev }) {
  const x = boat.time == null ? null : (1 - Math.min(boat.time - min, SPAN_SEC) / SPAN_SEC) * 100;
  return (
    <li className="oalv-row" data-testid={`oalv-boat-${boat.boat}`}>
      <span className="oalv-who">
        <BoatBadge n={boat.boat} size="sm" />
        <span translate="no">{boat.fullName}</span>
        <small>{boat.grade}</small>
      </span>
      <span className="oalv-track" aria-hidden="true">
        {x !== null && <b style={{ left: `${x}%`, background: getBoatChipBackground(boat.boat) }} />}
      </span>
      <span className="oalv-sec">{boat.absent ? word("absent") : (boat.time?.toFixed(2) ?? "－")}</span>
      {!boat.absent && (
        <span className={cellsClass(measured)}>
          <span>{hasPrev && <Rank {...boat.prevRanks[0]} />}</span>
          <span>{hasPrev && <Rank {...boat.prevRanks[1]} />}</span>
          <b>
            <Rank rank={boat.rank} tied={boat.tied} />
          </b>
          {measured && <span>{hasMawari && <Rank rank={boat.mawariRank} tied={boat.mawariTied} />}</span>}
          {measured && <span>{hasLap && <Rank rank={boat.lapRank} tied={boat.lapTied} />}</span>}
        </span>
      )}
    </li>
  );
}

/** hasPrev は前走の順位が読めたか。読めていない間は、前々走・前走の見出しも値も出さない（「－」は走っていない意味） */
export default function ExhibitionBoatTable({ boats, lapLabel, measured, hasPrev }) {
  const min = Math.min(...boats.filter((b) => b.time != null).map((b) => b.time));
  // 公表の無い項目（まわり足か一周の無い場・日）は、項目名も値も出さない（列の幅はそのまま）
  const hasMawari = boats.some((b) => b.mawariRank != null);
  const hasLap = boats.some((b) => b.lapRank != null);
  return (
    <>
      <div className="oalv-axis" aria-hidden="true">
        <span />
        <span>
          <span>遅い</span>
          <span>速い</span>
        </span>
        <span>秒</span>
      </div>
      <div className={`${cellsClass(measured)} oalv-cells--head`}>
        <span className="oalv-cells__group">{word("meetHead")}</span>
        {measured && (
          <span className="oalv-cells__group oalv-cells__group--measured">
            {hasMawari && word("mawariHead")}
            {hasMawari && hasLap && "・"}
            {/* 折るのは「・」の後だけ。「の順位」だけを次の行に落とさない */}
            <wbr />
            {hasLap && lapLabel}の順位
          </span>
        )}
        <span>{hasPrev && word("runBefore")}</span>
        <span>{hasPrev && word("runLast")}</span>
        <span>{word("runNow")}</span>
        {measured && <span>{hasMawari && word("mawariHead")}</span>}
        {measured && <span>{hasLap && lapLabel}</span>}
      </div>
      <ul className="oalv-boats">
        {boats.map((boat) => (
          <BoatLine key={boat.boat} {...{ boat, min, measured, hasMawari, hasLap, hasPrev }} />
        ))}
      </ul>
    </>
  );
}
