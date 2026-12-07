import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { getOutcomeDistribution } from "../../services/venueQueries.js";

// prediction から topPick を取得し、1着コースを抽出
export function useFirstBoat(prediction, selectedModel) {
  const [firstBoat, setFirstBoat] = useState(null);

  useEffect(() => {
    if (!prediction) {
      // 元の部品の挙動（初回描画は null、effect で確定）を保つため同期 setState のまま
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFirstBoat(null);
      return;
    }

    // prediction.topPick は選手オブジェクト { number: 1-6, name, ... } の形式
    const topPick = prediction.topPick;

    if (!topPick) {
      setFirstBoat(null);
      return;
    }

    // topPick.number から艇番を取得
    if (topPick.number) {
      setFirstBoat(topPick.number);
    } else {
      setFirstBoat(null);
    }
  }, [prediction, selectedModel]);

  return firstBoat;
}

// expanded が true になったとき、データを取得
export function useOutcomeData(expanded, venueCode, firstBoat) {
  const { t } = useTranslation();
  const [outcomeData, setOutcomeData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!expanded || !venueCode || firstBoat === null) {
      return;
    }

    const loadData = async () => {
      try {
        setLoading(true);
        setError(null);
        // 分母は同じ表の組の回数の和で取る（boatWinsOf、E-14）。決まり手の表は読まない
        setOutcomeData(await getOutcomeDistribution(venueCode));
      } catch (err) {
        setError(err.message || t("outcomePreview.fetchError"));
        console.error("Failed to load outcome data:", err);
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [expanded, venueCode, firstBoat, t]);

  return { outcomeData, loading, error };
}
