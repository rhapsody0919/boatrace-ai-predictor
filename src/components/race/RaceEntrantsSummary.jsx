import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import RacerLink from "./assist/RacerLink";
import BoatBadge from "./BoatBadge";
import RacerGradeBadge from "../racer/RacerGradeBadge";
import RacerLabelBundle from "../racer/RacerLabelBundle";
import { racerLabelList } from "../../pure/racerLabels.js";
import { useRookieYears } from "../../hooks/useRookieYears";
import { useRaceEntryFlyingRows } from "../../hooks/useRaceEntryFlyingRows";
import TermHintButton from "./TermHintButton";
import {
  FRONT_TAKING_MIN_RATE,
  FRONT_TAKING_MIN_RUNS,
} from "../../utils/frontTaking.js";
import { entrantRowsOf } from "../../utils/raceEntrants";
import { getRaceFrontTakingByRacer } from "../../services/racerQueries6.js";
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

/**
 * レース詳細のタブの上に置く出走6艇の1〜2行（BOA-1189 GS01-c）。艇番・選手名（/racer/N へのリンク）・級別だけ。
 *
 * 2026-11-01 オーナー決定（A案）で、着順・展示タイムと順位・展示前の案内を外した。中身が結果タブ・直前情報・
 * 出走表と重なり、タブが下がりすぎたため（基本情報タブが 375px で y=708 → 1242）。並びは艇番のまま、色付けなし。
 * 行はボット向け HTML（api/_lib/botRace.js）と同じ entrantRowsOf で組む
 */
// 札の根拠の「?」の文（付いている札の種類の分だけ。イン屋は付いた選手ごとの前付けの走数を続ける）
function helpTextOf({ t, rows, inyaIds, rookieYears, raceId }) {
  const inya = rows.filter((p) => p.racerId && inyaIds.has(`${raceId}:${p.racerId}`));
  const rookies = rows.filter((p) => rookieYears.get(String(p.racerId))?.year);
  const facts = inya.map((p) => `${p.name} ${t("frontTaking.facts", inyaIds.get(`${raceId}:${p.racerId}`))}`);
  const parts = [
    inya.length > 0 && [t("termHints.frontTaking", { minRuns: FRONT_TAKING_MIN_RUNS, minRate: FRONT_TAKING_MIN_RATE }), ...facts].join("。"),
    rookies.length > 0 && [t("racerLabels.help.rookie"), ...rookies.map((p) => `${p.name} ${t("rookieBadge.year", { year: rookieYears.get(String(p.racerId)).year })}`)].join("。"),
  ].filter(Boolean);
  return parts.length ? `${parts.join("。")}。` : null;
}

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
  const flyingRows = useRaceEntryFlyingRows(raceId);
  const rookieYears = useRookieYears(rows.map((r) => r.racerId));
  // 「?」は欄の見出しに1つだけ（札の根拠の説明。付いている札の種類の分だけ書く。イン屋は選手ごとの前付けの走数も）
  const helpText = helpTextOf({ t, rows, byNumber, inyaIds, rookieYears, raceId });
  if (rows.length === 0) return null;
  const list = (
    <>
      <div className="race-entrants__head">
        <span className="race-entrants__title">{t("raceSummary.title")}</span>

        {helpText && <TermHintButton termKey="racerLabels" explanation={helpText} />}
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
          <RacerLabelBundle
            labels={racerLabelList({
              flying: flyingRows?.get(p.number)?.f_count,
              late: flyingRows?.get(p.number)?.l_count,
              inya: Boolean(p.racerId) && inyaIds.has(`${raceId}:${p.racerId}`),
              rookieYear: rookieYears.get(String(p.racerId))?.year ?? null,
            })}
          />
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
