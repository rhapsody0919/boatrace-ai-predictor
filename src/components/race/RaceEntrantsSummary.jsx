import { useTranslation } from "react-i18next";
import RacerLink from "./assist/RacerLink";
import BoatBadge from "./BoatBadge";
import RacerGradeBadge from "../racer/RacerGradeBadge";
import TermHintButton from "./TermHintButton";
import {
  FRONT_TAKING_MIN_RATE,
  FRONT_TAKING_MIN_RUNS,
} from "../../utils/frontTaking.js";
import { entrantRowsOf } from "../../utils/raceEntrants";
import { useRootClass } from "../../hooks/useRootClass";
import { OPEN_SITE_FEEDBACK_EVENT } from "../siteFeedback/openEvent";
import "./RaceEntrantsSummary.css";

/**
 * レース詳細のタブの上に置く出走6艇の1〜2行（BOA-1189 GS01-c）。艇番・選手名（/racer/N へのリンク）・級別だけ。
 *
 * 2026-11-01 オーナー決定（A案）で、着順・展示タイムと順位・展示前の案内を外した。中身が結果タブ・直前情報・
 * 出走表と重なり、タブが下がりすぎたため（基本情報タブが 375px で y=708 → 1242）。並びは艇番のまま、色付けなし。
 * 行はボット向け HTML（api/_lib/botRace.js）と同じ entrantRowsOf で組む
 */
// 小数の桁をそろえる（無い・数でないときは —）
const fixed = (v, d) => {
  const n = Number(v);
  return v == null || v === "" || !Number.isFinite(n) ? "—" : n.toFixed(d);
};

// PC の2行目「勝率 8.71／機 40.0%」（全国勝率・モーター2連率の2つだけ。判定の語・▲▼は付けない、期間は「?」）
function PcNums({ player, t }) {
  return (
    <span className="race-entrants__nums" data-testid="race-pc-rail-nums">
      <span>
        <span className="race-entrants__k">{t("raceSummary.pcWinRate")}</span> {fixed(player?.winRate, 2)}
      </span>
      <span>
        <span className="race-entrants__k">{t("raceSummary.pcMotor")}</span> {fixed(player?.motor2Rate, 1)}%
      </span>
    </span>
  );
}

// 見出しの「新人の札 ?」（新人が1人以上いるときだけ）
function RookieHelp({ t }) {
  return (
    <>
      <span className="race-entrants__help-label" data-testid="race-entrants-rookie-help-label">
        {t("raceSummary.rookieHelpLabel")}
      </span>
      <TermHintButton termKey="rookie" />
    </>
  );
}

// 札「新人」と事実「デビューから87走」（前日まで0走は「初出走」）。札と事実は一組で折る
// （事実だけが次の行へ落ちないように。visual-designer の審査）
function RookieTag({ number, badge, rail, t }) {
  return (
    <span
      className={`race-entrants__rookie-tag${rail ? " race-entrants__rookie-tag--rail" : ""}`}
      data-testid={`race-entrants-rookie-${number}`}>
      <span className="race-entrants__rookie" aria-label={t("rookieBadge.badgeAria")}>
        {t("rookieBadge.badge")}
      </span>
      <span className="race-entrants__rookie-facts">
        {badge.starts === 0 ? t("rookieBadge.firstRun") : t("rookieBadge.facts", { starts: badge.starts })}
      </span>
    </span>
  );
}

/**
 * variant（PC の配置、pc-zero 2026-12-05 オーナー承認の骨組みと見本）:
 * - "rail": 1440px 以上の左の面。各艇の2行目に全国勝率・モーター2連率。画面に留まるご意見のボタンが本文の右端の
 *   数字を隠すので、body の印（pc-rail-page）で消し、面の一番下に入口を置く（見本の審査 P1）
 * 省くと今のまま（スマホ・タブレット）
 */
// 札を渡されないとき（札の取得をしない呼び手）は札なし
const NO_BADGES = { inyaIds: new Map(), rookies: new Map() };

export default function RaceEntrantsSummary({ players, raceId = null, variant = null, badges = NO_BADGES }) {
  const { t } = useTranslation();
  useRootClass("body", "pc-rail-page", variant === "rail");
  const rows = entrantRowsOf(players);
  const byNumber = new Map((players ?? []).map((p) => [p?.number, p]));
  const { inyaIds, rookies } = badges;
  // 「?」は欄の見出しに1つだけ（札の基準の説明。札が付く選手がいなければ説明する物も無い）
  const hasInya = rows.some((p) => inyaIds.has(`${raceId}:${p.racerId}`));
  const rookieOf = (p) => (p.racerId ? rookies.get(`${raceId}:${p.racerId}`) : undefined);
  if (rows.length === 0) return null;
  const list = (
    <>
      <div className="race-entrants__head">
        <span className="race-entrants__title">{t("raceSummary.title")}</span>

        {hasInya && (
          <>
            {/* 「?」が見出しの説明に読めた（ファン評価 P2）ので、何の説明かを「?」の前に言う */}
            <span
              className="race-entrants__help-label"
              data-testid="race-entrants-help-label"
            >
              {t("raceSummary.helpLabel")}
            </span>
            <TermHintButton
              termKey="frontTaking"
              values={{
                minRuns: FRONT_TAKING_MIN_RUNS,
                minRate: FRONT_TAKING_MIN_RATE,
              }}
            />
          </>
        )}
        {rows.some(rookieOf) && <RookieHelp t={t} />}
      </div>
    <ul
      className="race-entrants"
      data-testid="race-entrants"
      aria-label={t("raceSummary.title")}
    >
      {rows.map((p) => (
        <li key={p.number} className="race-entrants__item">
          <BoatBadge n={p.number} size="sm" />
          <RacerLink racerId={p.racerId} className="race-entrants__name">
            {p.name}
          </RacerLink>
          {/* 級は共通の札（RacerGradeBadge）。入れ物の class は試験と bot の照合が見る */}
          {p.grade && (
            <span className="race-entrants__grade" translate="no">
              <RacerGradeBadge grade={p.grade} />
            </span>
          )}
          {variant && <PcNums player={byNumber.get(p.number)} t={t} />}
          {p.racerId && inyaIds.has(`${raceId}:${p.racerId}`) && (
            <>
              <span
                className="race-entrants__inya"
                data-testid={`race-entrants-inya-${p.number}`}
                aria-label={t("frontTaking.badgeAria")}
              >
                {t("frontTaking.badge")}
              </span>
              {/* 札の根拠の事実。1行に収めるので範囲（2〜6号艇・過去2年）は「?」へ */}
              <span
                className="race-entrants__inya-facts"
                data-testid={`race-entrants-inya-facts-${p.number}`}
              >
                {t("frontTaking.facts", inyaIds.get(`${raceId}:${p.racerId}`))}
              </span>
            </>
          )}
          {rookieOf(p) && <RookieTag number={p.number} badge={rookieOf(p)} rail={variant === "rail"} t={t} />}
        </li>
      ))}
    </ul>
    </>
  );
  if (!variant) return list;
  return (
    <div className={`race-entrants-pc race-entrants-pc--${variant}`} data-testid="race-pc-rail">
      {/* 数字の札の説明は見出し（イン屋の札の「?」の置き場）の外に置く */}
      <span className="race-entrants__legend">
        {t("raceSummary.pcLegend")}
        <TermHintButton termKey="pcRailNumbers" />
      </span>
      <div className="race-entrants-pc__list">{list}</div>
      {variant === "rail" && (
        <button
          type="button"
          className="race-entrants-pc__feedback"
          onClick={() => window.dispatchEvent(new Event(OPEN_SITE_FEEDBACK_EVENT))}
        >
          {t("raceSummary.pcFeedback")}
        </button>
      )}
    </div>
  );
}
