import { useTranslation } from "react-i18next";
import { useRaceEntryFlyingRows } from "../../hooks/useRaceEntryFlyingRows.js";
import {
  retryFlyingRows,
  useFlyingRowsFailed,
  useFlyingRowsRetrying,
} from "../../hooks/flyingRowsStore.js";
import "./FlyingRowsMissing.css";

// F・L の本数の取得に失敗した場所に置く小さい印。印が無い＝F なし、と読まれないようにする。押すと全部の場所が取り直す。
// 2つの文を重ねて置き、片方だけを見せる（取り直し中に幅が変わって並びが動かないように）
export default function FlyingRowsMissing({ raceId }) {
  const { t } = useTranslation();
  useRaceEntryFlyingRows(raceId); // この印だけが出る場所でも読みが走るように（同じキーはキャッシュを共有）
  const failed = useFlyingRowsFailed(raceId);
  const retrying = useFlyingRowsRetrying();
  if (!failed) return null;
  const hidden = "flying-rows-missing__off";
  return (
    <button
      type="button"
      className="flying-rows-missing"
      onClick={retryFlyingRows}
      disabled={retrying}
      aria-label={retrying ? undefined : t("flyingRowsReloadAria")}
    >
      <span className={retrying ? hidden : undefined}>
        {t("flyingRowsReload")} <span aria-hidden="true">↻</span>
      </span>
      <span className={retrying ? undefined : hidden}>
        {t("flyingRowsLoading")}
      </span>
    </button>
  );
}
