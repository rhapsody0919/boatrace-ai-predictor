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
export default function RaceEntrantsSummary({ players, raceId = null }) {
  const { t } = useTranslation();
  const rows = entrantRowsOf(players);
  const inyaIds = useInyaRacerIds(rows, raceId);
  // 「?」は欄の見出しに1つだけ（札の基準の説明。札が付く選手がいなければ説明する物も無い）
  const hasInya = rows.some((p) => inyaIds.has(`${raceId}:${p.racerId}`));
  if (rows.length === 0) return null;
  return (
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
        </li>
      ))}
    </ul>
    </>
  );
}
