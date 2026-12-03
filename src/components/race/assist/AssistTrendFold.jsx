/**
 * 思考アシストの6艇比較・展開のレーンの下の「6艇の推移」（R-189・R-172、オーナー 2026-12-03「アシストに図で良い。
 * ただしグラフは部品を再利用する想定」）。基本情報タブの推移（BasicInfoTrend）をそのまま置き、アシスト専用の図は作らない。
 * 全国勝率は公式の期別の段、平均ST（直近30走）は30走の移動の線（右端がレーンの「直近30走」と同じ条件）。
 * 取得は基本情報タブと同じ hook（withCache の鍵も同じ）で、畳みを開いたときだけ6人分を取る。
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import Fold from "./Fold";
import BasicInfoTrend from "../basic-info/BasicInfoTrend";
import {
  useRacerPeriodStats,
  useScopedStats,
} from "../basic-info/useBasicInfoData";
import { recordsBeforeRace } from "../../../pure/basicInfoStats.js";

// アシストの項目 → 基本情報タブの推移の指標。ここに無い項目（このコースの平均ST・当地勝率・モーター・展示）は畳みを出さない
const TREND_OF = { nat_win: "winRate", st_mean30: "avgSt" };
// 畳みの名。文言の表（thinkingAssistCopy.js）は大きさの例外の上限にあり、行を足せないのでここに置く
const FOLD_TITLE = "6艇の推移を見る";

/** 6艇比較の項目か、展開のレーン（平均ST を直近30走で見ているとき）から、推移の指標を決める。出さないときは null */
function assistTrendMetric({ lens, metric, stBasis }) {
  if (metric) return TREND_OF[metric] ?? null;
  return lens === "flow" && stBasis === "overall" ? "avgSt" : null;
}

/** 6艇の推移の中身（ミニ出走表の平均ST（直近30走）の推移 V-35 も使う）。racers は {boat, name, racerId} */
export function TrendBody({ metric, racers, raceId }) {
  const sortedPlayers = racers
    .filter((r) => r.racerId)
    .map((r) => ({ number: r.boat, racerId: r.racerId, name: r.name }));
  const [selected, setSelected] = useState(null);
  const { scopedStatsByRacer, failedRacers } = useScopedStats({
    sortedPlayers,
    raceId,
    expandedBoat: null,
    needsOwnAggregation: true,
  });
  const raceDate = raceId?.slice(0, 10) ?? null;
  const period = useRacerPeriodStats(
    sortedPlayers.map((p) => p.racerId).join(","),
    raceDate,
  );
  // 表示中のレースより前の走だけ（基本情報タブと同じ。BOA-605）。失敗（null）は推移で「記録が足りない」と分ける
  const recordsOf = (racerId) => {
    if (failedRacers.has(racerId)) return null;
    const records = scopedStatsByRacer[racerId];
    return Array.isArray(records)
      ? recordsBeforeRace(records, raceId)
      : records;
  };
  const { t } = useTranslation();
  // 題は基本情報タブの「推移」の題と同じ文字（何の指標の、どの区切りの推移か。ファン評価 12/3）
  const title =
    metric === "winRate"
      ? t("basicInfo.trend.winRateTitle")
      : t("basicInfo.trend.title", {
          metric: t(`basicInfo.metrics.${metric}`),
        });
  return (
    <>
      <p className="trc-title">{title}</p>
      <BasicInfoTrend
        metric={metric}
        scope="all"
        grade="all"
        sortedPlayers={sortedPlayers}
        recordsOf={recordsOf}
        selectedBoat={selected}
        onSelectBoat={setSelected}
        winRate={{ ...period, raceDate }}
      />
    </>
  );
}

export default function AssistTrendFold({ state, racers, raceId }) {
  const metric = assistTrendMetric(state);
  if (!metric) return null;
  return (
    // 項目が替わったら畳み直す（別の指標の図を開いたまま出さない）
    <Fold key={metric} title={FOLD_TITLE}>
      <TrendBody metric={metric} racers={racers} raceId={raceId} />
    </Fold>
  );
}
