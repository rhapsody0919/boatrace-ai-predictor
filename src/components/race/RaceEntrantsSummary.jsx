import { useEffect, useState } from "react";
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
import { getRaceFrontTakingByRacer } from "../../services/racerQueries6.js";
import { getRaceRookieStarts } from "../../services/racerQueries9.js";
import { raceDateOf, rookieBadgeOf, rookieCandidateIds } from "../../pure/raceRookie.js";
import { useRootClass } from "../../hooks/useRootClass";
import { OPEN_SITE_FEEDBACK_EVENT } from "../siteFeedback/openEvent";
import "./RaceEntrantsSummary.css";

// 札の対象の選手と、その前付けの件数（母数の走・前付けの走）。DB 側で数えた前付けの件数（getRaceFrontTakingByRacer、6選手で1回）を使い、このレースより前の走で判定する。
// 結果は「raceId:racerId」→ 件数の表で持ち、別のレースの値を混ぜない。取得に失敗したら札なし（欄そのものは崩さない）
function useInyaRacerIds(rows, raceId) {
  const [found, setFound] = useState(() => new Map());
  const racerKey = rows.map((r) => r.racerId ?? "").join(",");
  useEffect(() => {
    const racerIds = racerKey.split(",").filter(Boolean);
    if (!raceId || racerIds.length === 0) return undefined;
    let cancelled = false;
    getRaceFrontTakingByRacer(racerIds, raceId)
      .then((byRacer) => {
        if (cancelled) return;
        const inya = racerIds.filter((racerId) => byRacer[racerId]?.isInya);
        if (inya.length === 0) return;
        setFound(
          (prev) =>
            new Map([
              ...prev,
              ...inya.map((racerId) => [
                `${raceId}:${racerId}`,
                { runs: byRacer[racerId].runs, taken: byRacer[racerId].taken },
              ]),
            ]),
        );
      })
      .catch((err) => {
        console.error("前付けの傾向の取得エラー:", err?.message);
      });
    return () => {
      cancelled = true;
    };
  }, [racerKey, raceId]);
  return found;
}

// 新人の札（docs/design/race-rookie-badge/spec.md、オーナー承認 2026-12-08）の対象の選手と、レースの日の前日までの出走の数。
// 登録番号 5070 以上の選手だけを読む（新人のいないレースは要求0回）。結果は「raceId:racerId」→ 札の中身で持ち、
// 別のレースの値を混ぜない。取得に失敗したら札なし（欄そのものは崩さない。イン屋の札と同じ）
function useRookieBadges(rows, raceId) {
  const [found, setFound] = useState(() => new Map());
  const racerKey = rows.map((r) => r.racerId ?? "").join(",");
  useEffect(() => {
    const raceDate = raceDateOf(raceId);
    const ids = rookieCandidateIds(racerKey.split(","), raceDate);
    if (!raceDate || ids.length === 0) return undefined;
    let cancelled = false;
    getRaceRookieStarts(ids, raceDate)
      .then((byRacer) => {
        if (cancelled) return;
        const badges = ids
          .map((id) => [id, byRacer[id] && rookieBadgeOf({ raceDate, ...byRacer[id] })])
          .filter(([, badge]) => badge);
        if (badges.length === 0) return;
        setFound((prev) => new Map([...prev, ...badges.map(([id, badge]) => [`${raceId}:${id}`, badge])]));
      })
      .catch((err) => {
        console.error("新人の札の走数の取得エラー:", err?.message);
      });
    return () => {
      cancelled = true;
    };
  }, [racerKey, raceId]);
  return found;
}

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
export default function RaceEntrantsSummary({ players, raceId = null, variant = null }) {
  const { t } = useTranslation();
  useRootClass("body", "pc-rail-page", variant === "rail");
  const rows = entrantRowsOf(players);
  const byNumber = new Map((players ?? []).map((p) => [p?.number, p]));
  const inyaIds = useInyaRacerIds(rows, raceId);
  const rookies = useRookieBadges(rows, raceId);
  // 「?」は欄の見出しに1つだけ（札の基準の説明。札が付く選手がいなければ説明する物も無い）
  const hasInya = rows.some((p) => inyaIds.has(`${raceId}:${p.racerId}`));
  const rookieOf = (p) => (p.racerId ? rookies.get(`${raceId}:${p.racerId}`) : undefined);
  const hasRookie = rows.some((p) => rookieOf(p));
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
        {hasRookie && <RookieHelp t={t} />}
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
          {rookieOf(p) && (
            <RookieTag number={p.number} badge={rookieOf(p)} rail={variant === "rail"} t={t} />
          )}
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
