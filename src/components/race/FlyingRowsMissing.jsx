import { useTranslation } from "react-i18next";
import { useRaceEntryFlyingRows } from "../../hooks/useRaceEntryFlyingRows.js";
import {
  retryFlyingRows,
  useFlyingRowsFailed,
  useFlyingRowsFailedAgain,
  useFlyingRowsRetrying,
} from "../../hooks/flyingRowsStore.js";
import { buildOfficialUrl } from "./PredictionPanelDerive.js";
import "./FlyingRowsMissing.css";

// 公式の出走表。レース ID は YYYY-MM-DD-会場-R
const officialUrlOf = (raceId) =>
  buildOfficialUrl(Number(raceId.slice(11, 13)), raceId.slice(0, 10), { raceNumber: Number(raceId.slice(14, 16)) });

// F・L の本数の取得に失敗した場所に置く小さい印。印が無い＝F なし、と読まれないようにする。押すと全部の場所が取り直す。
// 2つの文を重ねて置き、片方だけを見せる（取り直し中に幅が変わって並びが動かないように）
export default function FlyingRowsMissing({ raceId }) {
  const { t } = useTranslation();
  useRaceEntryFlyingRows(raceId); // この印だけが出る場所でも読みが走るように（同じキーはキャッシュを共有）
  const failed = useFlyingRowsFailed(raceId);
  const failedAgain = useFlyingRowsFailedAgain(raceId);
  const retrying = useFlyingRowsRetrying();
  if (!failed) return null;
  const hidden = "flying-rows-missing__off";
  return (
    <span className="flying-rows-missing-group">
      <button type="button" className="flying-rows-missing" onClick={retryFlyingRows} disabled={retrying}>
        <span className={retrying ? hidden : undefined}>
          {t(failedAgain ? "flyingRowsStillFailed" : "flyingRowsFailed")} <span aria-hidden="true">↻</span>{" "}
          {t("flyingRowsRetry")}
        </span>
        <span className={retrying ? undefined : hidden}>
          {t("flyingRowsLoading")}
        </span>
      </button>
      {failedAgain && (
        <a className="flying-rows-missing__official" href={officialUrlOf(raceId)} target="_blank" rel="noopener noreferrer">
          {t("flyingRowsOfficial")}
        </a>
      )}
    </span>
  );
}

// 失敗の時だけ、F の札が出る行の見出しに添える字（6つの欄には並べない）
export function FlyingRowsOff({ raceId }) {
  const { t } = useTranslation();
  if (!useFlyingRowsFailed(raceId)) return null;
  return <span className="flying-rows-off">{t("flyingRowsNotRetrieved")}</span>;
}
