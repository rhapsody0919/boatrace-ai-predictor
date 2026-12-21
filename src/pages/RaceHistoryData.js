import { useState, useEffect } from "react";
import { getRaceHistorySummary } from "../services/scheduleQueries.js";
import { getDaysAgoJST } from "../utils/dateUtils";
import { toDateInfos, groupByMonth, latestMonthOf, pickResultDate } from "./RaceHistoryLogic";

// 利用可能な日付を取得し、月別にグループ化（サマリーRPCで1回のクエリ）と、月の開閉
export function useRaceHistoryData() {
  const [groupedDates, setGroupedDates] = useState({});
  const [loading, setLoading] = useState(true);
  const [expandedMonths, setExpandedMonths] = useState({});
  // 失敗は「データなし」にせず state に持って画面が DataFetchError を出す
  const [error, setError] = useState(null);
  const [resultDate, setResultDate] = useState(null);

  // 月の切り替え
  const toggleMonth = (yearMonth) => {
    setExpandedMonths((prev) => ({
      ...prev,
      [yearMonth]: !prev[yearMonth],
    }));
  };

  useEffect(() => {
    const fetchSummary = async () => {
      try {
        setLoading(true);

        // サマリーRPCで全日付分の統計を1回のクエリで取得
        const summary = await getRaceHistorySummary(90);
        const infos = toDateInfos(summary);
        const grouped = groupByMonth(infos);
        setResultDate(pickResultDate(infos, getDaysAgoJST(1)));

        setGroupedDates(grouped);

        // 最新月のみ展開
        const latestMonth = latestMonthOf(grouped);
        if (latestMonth) {
          setExpandedMonths({ [latestMonth]: true });
        }
      } catch (error) {
        console.error("日付データの取得エラー:", error);
        setError(error);
        // 一覧が取れなくても、昨日の結果は昨日の日付で取りに行く
        setResultDate({ date: getDaysAgoJST(1), isYesterday: true });
      } finally {
        setLoading(false);
      }
    };

    fetchSummary();
  }, []);

  return { groupedDates, loading, error, resultDate, expandedMonths, toggleMonth };
}
