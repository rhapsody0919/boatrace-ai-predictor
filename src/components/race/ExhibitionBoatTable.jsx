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

function BoatLine({ boat, min, measured, hasMawari }) {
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
          <span>
            <Rank {...boat.prevRanks[0]} />
          </span>
          <span>
            <Rank {...boat.prevRanks[1]} />
          </span>
          <b>
            <Rank rank={boat.rank} tied={boat.tied} />
          </b>
          {measured && <span>{hasMawari && <Rank rank={boat.mawariRank} tied={boat.mawariTied} />}</span>}
          {measured && (
            <span>
              <Rank rank={boat.lapRank} tied={boat.lapTied} />
            </span>
          )}
        </span>
      )}
    </li>
  );
}

export default function ExhibitionBoatTable({ boats, lapLabel, measured }) {
  const min = Math.min(...boats.filter((b) => b.time != null).map((b) => b.time));
  // まわり足を出さない場は、項目名も値も出さない（列の幅はそのまま）
  const hasMawari = boats.some((b) => b.mawariRank != null);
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
            {hasMawari && `${word("mawariHead")}・`}
            {/* 折るのは「・」の後だけ。「の順位」だけを次の行に落とさない */}
            <wbr />
            {lapLabel}の順位
          </span>
        )}
        <span>{word("runBefore")}</span>
        <span>{word("runLast")}</span>
        <span>{word("runNow")}</span>
        {measured && <span>{hasMawari && word("mawariHead")}</span>}
        {measured && <span>{lapLabel}</span>}
      </div>
      <ul className="oalv-boats">
        {boats.map((boat) => (
          <BoatLine key={boat.boat} boat={boat} min={min} measured={measured} hasMawari={hasMawari} />
        ))}
      </ul>
    </>
  );
}
