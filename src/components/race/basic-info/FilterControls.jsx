import { useTranslation } from "react-i18next";
import "../DataRaceTable.css";
import { slashDate } from "../../../utils/formatters";
import TermHintButton from "../TermHintButton";
import InlineFetchError from "../../InlineFetchError";
import { ownMetricLabel } from "./format";
import { racecardRateWindowOf } from "../../../pure/racecardRateWindow.js";
import { PERIODS, previousTermRange } from "../../../pure/basicInfoStats.js";
import { RACE_PAGE_FROM } from "../../../utils/analogySimilarDisplay";

const METRICS = ["winRate", "top2Rate", "top3Rate", "avgSt"];
const SCOPES = ["national", "local"];
const GRADES = ["all", "ippan", "sgg1"];
// 期間フィルタ（PERIODS）に「初日」「最終日」は**足さない**。2026-09-15時点では
// 判定に使うrace_conditions.series_day/is_final_dayが全件nullだったため削除した
// 経緯があるが、この2列は現在99.9%埋まっている（2026-09-28実測、2026-02-01以降
// 36,607/36,629行＝99.94%。残る22行は当日＝スクレイプ前の分）。それでも
// 足さない理由は2つで、いずれもデータの有無とは関係ない。
//   1. **条件別タブで既に出している**（CONDITION_ROWSのfirstDay/finalDay、PR #831
//      で出荷済み。basicInfoStats.js参照）。足すと同じ数字が同じタブの2箇所に出る
//   2. **軸の意味が混ざる**。PERIODSは「今期／過去3ヶ月／直近1ヶ月」という
//      *時間の幅* の軸で、初日・最終日は幅ではなく *条件*（当地・一般戦・波5cm以上
//      と同じ仲間）。条件は条件別タブ側が持つ、という切り分けを崩さない
// なお母数は足りている（初日の走数は中央24走、SMALL_SAMPLE_THRESHOLDを割るのは
// 0.6%。2026-09-28実測）ので、将来「初日×当地×SG・G1」のような掛け合わせが
// 欲しくなったら条件別タブ側を多軸化するのが筋。1の重複が言えるのは既定状態
// （全国・全レース）についてで、当地やSG・G1を選ぶと条件別タブ側は絞らない
// 集計のままなので数字は一致しない
const PRESETS = [
  { scope: "local", grade: "ippan" },
  { scope: "local", grade: "sgg1" },
  { scope: "national", grade: "sgg1" },
];

// チップ（選択肢のボタン）の組。押すと onSelect(値) を呼ぶ
function ChipGroup({ label, values, current, onSelect, renderLabel }) {
  return (
    <div className="rbit-chip-row" role="group" aria-label={label}>
      {values.map((v) => (
        <button
          key={v}
          type="button"
          className={`rbit-chip${current === v ? " is-active" : ""}`}
          onClick={() => onSelect(v)}
        >
          {renderLabel(v)}
        </button>
      ))}
    </div>
  );
}

function PresetRow({ scope, grade, setScope, setGrade }) {
  const { t } = useTranslation();
  const isPresetActive = (preset) =>
    preset.scope === scope && preset.grade === grade;

  return (
    <div className="rbit-preset-row">
      {PRESETS.map((preset, idx) => (
        <button
          key={idx}
          type="button"
          className={`rbit-preset${isPresetActive(preset) ? " is-active" : ""}`}
          onClick={() => {
            setScope(preset.scope);
            setGrade(preset.grade);
          }}
        >
          {/* 日本語は「当地一般戦」と続けて書くが、英語・韓国語は語間に
                スペースが要るため区切りをロケール側に持たせる */}
          {t("basicInfo.presetLabel", {
            scope: t(`basicInfo.scopes.${preset.scope}`),
            grade: t(`basicInfo.grades.${preset.grade}`),
          })}
        </button>
      ))}
    </div>
  );
}

// 「公式」の4つの値の集計期間。勝率・2連率・3連率は出走表の窓（全国・当地）、平均ST は公式の期。
// 期間の段に4つ全部を書く（一部を本文に残すと読み落とす。visual-designer 2026-12-12）。節の初日が分からなければ出さない
function racecardPeriodText(t, meetStart, avgPeriod) {
  const w = racecardRateWindowOf(meetStart);
  if (!w) return undefined;
  return t("basicInfo.racecardRatePeriod", {
    national: slashDate(w.nationalFrom),
    local: slashDate(w.localFrom),
    avgFrom: slashDate(avgPeriod.calcFrom),
    avgTo: slashDate(avgPeriod.calcTo),
  });
}

// 前期の注記の範囲。当サイトの記録の始まり（RACE_PAGE_FROM）より前は数えられないので始まりを切る。期の全部が前なら null
function prevTermRecordedRange(currentTermFrom) {
  const prev = previousTermRange(currentTermFrom);
  if (!prev || prev.to < RACE_PAGE_FROM) return null;
  return {
    from: prev.from < RACE_PAGE_FROM ? RACE_PAGE_FROM : prev.from,
    to: prev.to,
  };
}

function PeriodChips({ period, setPeriod, officialAvgSt, metric, scope }) {
  const { t } = useTranslation();
  return (
    <div className="rbit-chip-row">
      {PERIODS.map((p) => (
        <button
          key={p}
          type="button"
          className={`rbit-chip${period === p ? " is-active" : ""}`}
          onClick={() => setPeriod(p)}
        >
          {t(`basicInfo.periods.${p}`)}
          {/* 公式の全国の率は出走表の窓（節の初日の月を含む過去6か月）で、今期の累積ではない。札に書く（オーナー 2026-12-22）。
              当地の率（約2〜3年）と平均ST（公式の期）は窓が違うので付けない（ファン評価 P1） */}
          {p === "official" &&
            scope === "national" &&
            metric !== "avgSt" &&
            t("basicInfo.periodOfficialSpan")}
        </button>
      ))}
      {/* 「公式」の期間は「?」に出す（公式の出走表と同じ期。BOA-775）。勝率・2連率・3連率は出走表の値で、窓は
          公式の期でなく節の初日で決まるので、「?」の頭の集計期間の1行に出す（plan.md §14 案B、racecardRateWindow.js） */}
      {officialAvgSt?.period && (
        <TermHintButton
          termKey="basicInfoOfficial"
          values={{
            from: slashDate(officialAvgSt.period.calcFrom),
            to: slashDate(officialAvgSt.period.calcTo),
          }}
          period={racecardPeriodText(
            t,
            officialAvgSt.meetStart,
            officialAvgSt.period,
          )}
        />
      )}
    </div>
  );
}

function PeriodDetails({
  metric,
  scope,
  period,
  setPeriod,
  officialAvgSt,
  onRetryOfficialAvgSt,
  currentTermFrom,
}) {
  const { t } = useTranslation();
  return (
    <details className="rbit-period-details">
      <summary>{t("basicInfo.periodSummary")}</summary>
      <PeriodChips
        period={period}
        setPeriod={setPeriod}
        officialAvgSt={officialAvgSt}
        metric={metric}
        scope={scope}
      />
      {period === "official" && metric === "avgSt" && scope === "local" && (
        <p className="rbit-period-caveat">
          {t("basicInfo.periodOfficialNoLocalSt")}
        </p>
      )}
      {period === "term" && currentTermFrom && (
        <p className="rbit-period-caveat">
          {t("basicInfo.periodCurrentNote", {
            from: slashDate(currentTermFrom),
          })}
        </p>
      )}
      {period === "prevTerm" && currentTermFrom && (
        <p className="rbit-period-caveat">
          {prevTermRecordedRange(currentTermFrom)
            ? t("basicInfo.periodPrevNote", {
                from: slashDate(prevTermRecordedRange(currentTermFrom).from),
                to: slashDate(prevTermRecordedRange(currentTermFrom).to),
              })
            : t("basicInfo.periodPrevNoRecord")}
        </p>
      )}
      {officialAvgSt === null &&
        period === "official" &&
        metric === "avgSt" && (
          <InlineFetchError onRetry={onRetryOfficialAvgSt} />
        )}
    </details>
  );
}

// 指標・範囲・グレード・プリセット・期間の絞り込み操作
export default function FilterControls({
  metric,
  setMetric,
  scope,
  setScope,
  grade,
  setGrade,
  period,
  setPeriod,
  needsOwnAggregation,
  officialAvgSt,
  onRetryOfficialAvgSt,
  currentTermFrom,
  viewSlot = null,
  hidePeriod = false,
  hideScope = false,
}) {
  const { t } = useTranslation();
  // 勝率の推移は公式の期別成績の図（WinRateTrend）なので、そのとき札と注意の文を自社集計の「1着率」にしない（#4104 のファン評価 P2）
  const ownLabels = needsOwnAggregation && !hideScope;

  return (
    <>
      {/* 題・副題（design-system「表とグラフ」1: 形は1つ）。題の見た目はデータ出走表の題と同じにする。副題は rbit-note のまま（drt-subtitle と同じ型で、ko の keep-all が効く）
          （同じタブの直下にあり DataRaceTable.css が読まれている） */}
      <h3 className="drt-title">📊 {t("basicInfo.title")}</h3>
      <p className="rbit-note">{t("basicInfo.note")}</p>

      <ChipGroup
        label={t("basicInfo.metricLabel")}
        values={METRICS}
        current={metric}
        onSelect={setMetric}
        renderLabel={(m) =>
          ownLabels ? ownMetricLabel(t, m) : t(`basicInfo.metrics.${m}`)
        }
      />

      {metric === "winRate" && ownLabels && (
        <p className="rbit-metric-caveat">
          {t("basicInfo.winRateSwitchCaveat")}
        </p>
      )}

      {/* 「今の値｜推移」の切り替えは指標の札のすぐ下（visual-designer 11/24） */}
      {viewSlot}

      {/* 勝率の推移は公式の期の値なので、範囲・グレードの絞り込みが効かない。効かない札は出さない */}
      {!hideScope && (
        <>
          <ChipGroup
            label={t("basicInfo.scopeLabel")}
            values={SCOPES}
            current={scope}
            onSelect={setScope}
            renderLabel={(s) => t(`basicInfo.scopes.${s}`)}
          />

          <ChipGroup
            label={t("basicInfo.gradeLabel")}
            values={GRADES}
            current={grade}
            onSelect={setGrade}
            renderLabel={(g) => t(`basicInfo.grades.${g}`)}
          />

          <PresetRow
            scope={scope}
            grade={grade}
            setScope={setScope}
            setGrade={setGrade}
          />
        </>
      )}

      {/* 推移は期間を使わない（推移そのものが期間を表す）ので、推移の画面では出さない */}
      {!hidePeriod && (
        <PeriodDetails
          metric={metric}
          scope={scope}
          period={period}
          setPeriod={setPeriod}
          officialAvgSt={officialAvgSt}
          onRetryOfficialAvgSt={onRetryOfficialAvgSt}
          currentTermFrom={currentTermFrom}
        />
      )}
    </>
  );
}
