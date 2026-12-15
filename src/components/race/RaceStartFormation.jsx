import { useId } from "react";
import { useTranslation } from "react-i18next";
import { BOAT_COLORS, getBoatChipBackground } from "../../utils/colors";
import { formationStText } from "./startFormation";

const W = 351;
const H = 232;
const TOP = 22;
// 1艇身≒0.13秒。龍神ソナーのスリットの形の絵（SlitShapeIcon）と同じ実縮尺
const SPB = 0.13;
const L = 58;
const LINE_X = W - 56;
// 遅い艇でも左の札（コース・艇番・「前付け」の札の右端 110）に重ならない位置で止める。艇の長さは40なので
// 舳先は 154 以上（ST 約0.32秒より遅い艇はここで止まる。桐生 2026-09-25 1R の 0.33 が前付けの札に重なった）
const MIN_X = 154;
// 艇の右に置く数字（「F.04」「0.15」）の幅の目安と、「最速」（空白＋2字、13px）を足す分。
// 右に置くとスリットの線をまたぐ艇（線に近い速い艇・F）は艇の左に置く。線に近い艇の数字が左に縦にそろい、
// 線が字を横切らない（最速の艇の「最速」が絵の右端で切れ、線が数字を横切っていた。visual-designer 2026-12-12）
const LABEL_W = 44;
const FASTEST_W = 30;

const K = "result.startFormation";

/**
 * 艇番の札（欠場は薄く）。表・一覧の正の BoatBadge と同じ丸と地の色（M 規則4、design-system.md 決まり7）。
 * SVG の中なので BoatBadge の span は置けず、角の丸みを半分にした四角で丸を描く（rect は e2e の左端の測りが読む）
 */
function FormationBadge({ r, y }) {
  const color = BOAT_COLORS[r.boat] || BOAT_COLORS[1];
  return (
    <>
      <rect
        x="48"
        y={y - 9}
        width="18"
        height="18"
        rx="9"
        // 3・4・6号艇の濃い地は CSS の変数なので、属性でなく style で塗る
        style={{ fill: getBoatChipBackground(r.boat) }}
        fillOpacity={r.absent ? 0.45 : 1}
        stroke="#ffffff"
        strokeOpacity=".5"
      />
      <text
        x="57"
        y={y + 4}
        fill={color.text}
        fillOpacity={r.absent ? 0.6 : 1}
        className="rr-fm-badge"
        textAnchor="middle"
      >
        {r.boat}
      </text>
    </>
  );
}

function AbsentRow({ r, y, t }) {
  return (
    <g data-boat={r.boat} data-absent="true">
      <text x="4" y={y + 4} className="rr-fm-label rr-fm-dim">
        {t(`${K}.absentLabel`)}
      </text>
      <FormationBadge r={r} y={y} />
      <text x="74" y={y + 4} className="rr-fm-label rr-fm-dim">
        {t(`${K}.absent`, { boat: r.boat })}
      </text>
    </g>
  );
}

const hullAt = (x, y) => `M${x} ${y} l-22 -6 l-18 0 l0 12 l18 0 z`;

function MaeTag({ y, t }) {
  return (
    <>
      <rect x="70" y={y - 8} width="40" height="16" rx="8" fill="#ffd27a" />
      <text x="90" y={y + 4} className="rr-fm-mae" textAnchor="middle">
        {t(`${K}.mae`)}
      </text>
    </>
  );
}

function LateHull({ y, t }) {
  return (
    <>
      <path
        d={hullAt(MIN_X, y)}
        fill="none"
        stroke="#cfd8dc"
        strokeDasharray="3 2"
        strokeWidth="1.5"
      />
      <text x={MIN_X + 6} y={y + 4} className="rr-fm-st rr-fm-late">
        {t(`${K}.late`)}
      </text>
    </>
  );
}

function StHull({ r, y, color, t }) {
  // 遅い艇は左の札の手前で、大きな F（浜名湖 2026-09-14 6R の F.11）は絵の右端の手前で止める
  const x = Math.min(
    W - 4,
    Math.max(MIN_X, LINE_X - ((r.flying ? -r.st : r.st) / SPB) * L),
  );
  const left = x + LABEL_W + (r.fastest ? FASTEST_W : 0) > LINE_X;
  return (
    <>
      <path
        className="rr-fm-hull"
        d={hullAt(x, y)}
        fill={color.bg}
        stroke={r.flying ? "#ff6b6b" : "#ffffff"}
        strokeWidth={r.flying ? 2.5 : 1}
        strokeOpacity={r.flying ? 1 : 0.6}
      />
      {/* 数字は艇の右。右に置くとスリットの線をまたぐときは艇の左（艇の長さ40＋間4） */}
      <text
        x={left ? x - 44 : x + 4}
        y={y + 4}
        textAnchor={left ? "end" : undefined}
        className={`rr-fm-st${r.flying ? " rr-fm-flying" : ""}`}
      >
        {formationStText(r.st, r.flying)}
        {r.fastest ? ` ${t("result.fastestStartTag")}` : ""}
      </text>
    </>
  );
}

function BoatRow({ r, y, t }) {
  const color = BOAT_COLORS[r.boat] || BOAT_COLORS[1];
  return (
    <g
      data-boat={r.boat}
      data-course={r.course}
      data-mae={r.mae ? "true" : undefined}
    >
      <text x="4" y={y + 4} className="rr-fm-label">
        {t(`${K}.course`, { course: r.course })}
      </text>
      <FormationBadge r={r} y={y} />
      {r.mae && <MaeTag y={y} t={t} />}
      {r.late || r.st == null ? (
        <LateHull y={y} t={t} />
      ) : (
        <StHull r={r} y={y} color={color} t={t} />
      )}
    </g>
  );
}

function FormationRow({ r, y, t }) {
  return r.absent ? (
    <AbsentRow r={r} y={y} t={t} />
  ) : (
    <BoatRow r={r} y={y} t={t} />
  );
}

function ScaleBar({ t }) {
  return (
    <g className="rr-fm-scale">
      <line x1={LINE_X - L} x2={LINE_X} y1={H - 14} y2={H - 14} />
      <line x1={LINE_X - L} x2={LINE_X - L} y1={H - 18} y2={H - 10} />
      <line x1={LINE_X} x2={LINE_X} y1={H - 18} y2={H - 10} />
      <text x={LINE_X - L - 6} y={H - 10} textAnchor="end">
        {t(`${K}.scale`)}
      </text>
    </g>
  );
}

function FormationHeader({ t }) {
  return (
    <>
      <text x={LINE_X} y="14" className="rr-fm-faint" textAnchor="middle">
        {t(`${K}.slit`)}
      </text>
      <text x={W - 6} y="14" className="rr-fm-faint" textAnchor="end">
        {t(`${K}.flyingSide`)}
      </text>
      <text x="74" y="14" className="rr-fm-faint">
        {t(`${K}.slower`)}
      </text>
    </>
  );
}

function LaneLines({ rows, lane }) {
  return rows
    .slice(1)
    .map((_, i) => (
      <line
        key={`l${i}`}
        x1="70"
        x2={W}
        y1={TOP + lane * (i + 1)}
        y2={TOP + lane * (i + 1)}
        stroke="#ffffff"
        strokeOpacity=".12"
      />
    ));
}

/**
 * レース結果のスタート隊形（BOA-811、承認モック docs/design/race-result-start-formation/mock）。
 * 横から見たスリット通過の並び。上が1コース、右のスリット線に近いほど早い。F は線の先に赤、出遅れは点線の艇、
 * 欠場は一番下の行に薄く。水面の色は SlitShapeIcon と同じ固定の色（ダークモードでも変えない）
 * 直前情報タブのスタート展示の並びにも使う（題と説明の文だけ変える。オーナー 2026-12-15）
 * @param {{rows: ReturnType<import("./startFormation").startFormationRows>, titleKey?: string, captionKey?: string}} props
 */
export default function RaceStartFormation({
  rows,
  titleKey = `${K}.title`,
  captionKey = `${K}.caption`,
}) {
  const { t } = useTranslation();
  const gid = useId().replace(/:/g, "");
  const lane = (H - TOP - 26) / Math.max(rows.length, 6);
  return (
    <section className="rr-formation" aria-labelledby={`${gid}-h`}>
      <h5 className="rr-formation-title" id={`${gid}-h`}>
        {t(titleKey)}
      </h5>
      <p className="rr-note rr-formation-caption">{t(captionKey)}</p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="rr-formation-svg"
        role="img"
        aria-label={t(`${K}.aria`)}
      >
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1d4f73" />
            <stop offset="1" stopColor="#123a57" />
          </linearGradient>
        </defs>
        <rect width={W} height={H} rx="8" fill={`url(#${gid})`} />
        <FormationHeader t={t} />
        <LaneLines rows={rows} lane={lane} />
        <line
          className="rr-fm-slit"
          x1={LINE_X}
          x2={LINE_X}
          y1={TOP - 2}
          y2={H - 22}
          stroke="#ffffff"
          strokeWidth="2"
          strokeDasharray="4 3"
        />
        {rows.map((r, i) => (
          <FormationRow
            key={r.boat}
            r={r}
            y={TOP + lane * i + lane / 2}
            t={t}
          />
        ))}
        <ScaleBar t={t} />
      </svg>
    </section>
  );
}
