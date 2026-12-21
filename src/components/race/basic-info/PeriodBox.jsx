import { useTranslation } from "react-i18next";
import { pickPeriodStats } from "../../../pure/basicInfoStats.js";
import { slashDatePadded } from "./format";
import { periodColumns } from "../../../pure/racerWinRateSteps.js";
import PeriodColumnsTable from "./PeriodColumnsTable";
import TermHintButton from "../TermHintButton";

// 出走表の値（全国）。上のバーの既定（全国・今期）と同じ公式値（race_entries、追加クエリ無し）。
// 出走表の勝率は期が替わっても数え直されないので「今期」と呼ばず、バーを当地に切り替えても
// 全国のままなので「全国」と書く（BOA-439 のファン評価）。平均STは出走表に値が無いので出さない
function NowValues({ nowRow }) {
  const { t } = useTranslation();
  const win = nowRow?.win_rate;
  const top2 = nowRow?.global_2rate;
  if (win == null && top2 == null) return null;
  return (
    <>
      <div className="rbit-period-head">
        <div className="rbit-period-heading">{t("basicInfo.periodNowTitle")}</div>
        {/* 窓と「出走数は載らない」は「?」へ（M2、plan.md §14） */}
        <TermHintButton
          termKey="basicInfoNowValues"
          period={t("basicInfo.periodNowWindow")}
        />
      </div>
      <div className="rbit-period-values">
        {/* 単位は値側に付ける（NULL のとき「—%」にしない） */}
        <span>
          {t("basicInfo.periodWinRate", {
            value: win == null ? "—" : Number(win).toFixed(2),
          })}
        </span>
        <span>
          {t("basicInfo.periodTop2Rate", {
            value: top2 == null ? "—" : `${Number(top2).toFixed(1)}%`,
          })}
        </span>
      </div>
    </>
  );
}

// 前期を取り込む前（公式の fan の公開待ち）は、表も直近2年も前々期で終わる。
// 値の行は通常と同じ見た目なので、本文と同じ大きさ・色で注記する（ファン評価1周目 P2）
function FallbackNote({ period }) {
  const { t } = useTranslation();
  if (!period.fallback) return null;
  return (
    <p className="rbit-period-note rbit-period-pending">
      {t("basicInfo.periodFallbackNote", {
        from: slashDatePadded(period.pending.calcFrom),
        to: slashDatePadded(period.pending.calcTo),
      })}
    </p>
  );
}

// 前期を含む直近4期（2年）の優出・優勝の合計（BOA-326）。範囲と回数を分け、回数は1つの塊で
// 折り返す（375pxで「回」だけが次の行に落ちた。ファン評価2周目 P2）
function RecentTotals({ period }) {
  const { t } = useTranslation();
  return (
    <div className="rbit-period-finals">
      <span className="rbit-period-recent">
        {t(
          period.fallback
            ? "basicInfo.periodRecentRangeFallback"
            : "basicInfo.periodRecentRange",
          {
            from: period.recent.from.slice(0, 7).replace("-", "/"),
            to: period.recent.to.slice(0, 7).replace("-", "/"),
          },
        )}
        <span className="rbit-period-recent-counts">
          {t("basicInfo.periodRecentCounts", {
            finals: period.recent.finals,
            wins: period.recent.wins,
          })}
        </span>
      </span>
    </div>
  );
}

// 箱は出走表の値（全国）と直近2年の優出・優勝だけ。前期の勝率・2連率・平均ST・優出・優勝は
// 下の表（R-10）の右端の列と同じ値なので箱から外し、前期との差も出さない（オーナー 2026-11-29
// 案A）。差は偶然の幅を見ずに赤・緑を付けていた（plan §14 と食い違い）
export default function PeriodBox({ periodStats, racerId, raceId, nowRow }) {
  const raceDate = (raceId ?? "").slice(0, 10);
  const period = pickPeriodStats(periodStats, racerId, raceDate);
  if (!period) return null;
  return (
    <div className="rbit-period">
      <NowValues nowRow={nowRow} />
      <FallbackNote period={period} />
      <RecentTotals period={period} />
      <PeriodColumnsTable
        columns={periodColumns(periodStats, racerId, raceDate)}
      />
    </div>
  );
}
