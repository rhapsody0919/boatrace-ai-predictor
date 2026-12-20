// 5号艇・6号艇アラートのある艇（レース詳細の見出し・出走表・タブ名、トップと /today の行の札の元）。
// 1日1回の取得（getOuterAlertBoatsDay、キャッシュ共有）で、行ごとに要求を飛ばさない。
// 札は補助の印なので、取得に失敗したら札を出さない（console.error に残す）。失敗の表示は押した先の AI予想タブの節が持つ。
// ja だけ・isOuterAlertEnabled に従う（AI予想タブの節と同じ出し分け）
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { isOuterAlertEnabled } from "../config/featureFlags";
import { getOuterAlertBoatsDay } from "../services/predictionQueries5.js";

const NONE = Object.freeze([]);

/** その日の race_id→艇番の配列（読み込み前・失敗・対象外は null） */
export function useOuterAlertDay(date) {
  const { i18n } = useTranslation();
  const on = isOuterAlertEnabled() && i18n.resolvedLanguage === "ja" && Boolean(date);
  const [byRace, setByRace] = useState(null);
  useEffect(() => {
    if (!on) return undefined;
    let alive = true;
    getOuterAlertBoatsDay(date)
      .then((entries) => alive && setByRace(new Map(entries)))
      .catch((error) => console.error("5号艇・6号艇アラートの札の元を読み込めませんでした:", error));
    return () => {
      alive = false;
    };
  }, [on, date]);
  return on ? byRace : null;
}

/** そのレースのアラートの艇（無ければ空の配列） */
export function useOuterAlertBoats(raceId) {
  const byRace = useOuterAlertDay(raceId ? String(raceId).slice(0, 10) : null);
  return byRace?.get(raceId) ?? NONE;
}
