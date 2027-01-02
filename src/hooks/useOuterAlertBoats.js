// 5号艇・6号艇アラートのある艇（レース詳細の見出し・出走表・タブ名、トップと /today の行の札の元）。
// 1日1回の取得（getOuterAlertBoatsDay、キャッシュ共有）で、行ごとに要求を飛ばさない。
// 札は補助の印なので、取得に失敗したら札を出さない（console.error に残す）。失敗の表示は押した先の AI予想タブの節が持つ。
// 欠場の読みだけの失敗は札を出したままにし（欠場の艇にも付き得る）、呼び手が absentFailed を見て失敗の文を添える。
// ja だけ・isOuterAlertEnabled に従う（AI予想タブの節と同じ出し分け）
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { isOuterAlertEnabled } from "../config/featureFlags";
import { getOuterAlertBoatsDay } from "../services/predictionQueries5.js";

const NONE = Object.freeze([]);

/** その日の { byRace: race_id→艇番の配列, absentFailed }（読み込み前・失敗・対象外は null） */
export function useOuterAlertDay(date) {
  const { i18n } = useTranslation();
  const on = isOuterAlertEnabled() && i18n.resolvedLanguage === "ja" && Boolean(date);
  const [day, setDay] = useState(null);
  useEffect(() => {
    if (!on) return undefined;
    let alive = true;
    getOuterAlertBoatsDay(date)
      .then(({ byRace, absentFailed }) => alive && setDay({ byRace: new Map(byRace), absentFailed }))
      .catch((error) => console.error("5号艇・6号艇アラートの札の元を読み込めませんでした:", error));
    return () => {
      alive = false;
    };
  }, [on, date]);
  return on ? day : null;
}

/** そのレースのアラートの艇と、欠場を確かめられていないか（札が出る時だけ true） */
export function useOuterAlert(raceId) {
  const day = useOuterAlertDay(raceId ? String(raceId).slice(0, 10) : null);
  const boats = day?.byRace.get(raceId) ?? NONE;
  return { boats, absentFailed: boats.length > 0 && day.absentFailed };
}

/** そのレースのアラートの艇（無ければ空の配列） */
export function useOuterAlertBoats(raceId) {
  return useOuterAlert(raceId).boats;
}
