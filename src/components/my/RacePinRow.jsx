import { useLocation } from "react-router-dom";
import { MY_DASHBOARD_PUBLIC } from "../../config/featureFlags";
import { parseLangFromPath } from "../../config/languages.js";
import RacePinButton from "./RacePinButton.jsx";

/**
 * レース詳細の「戻る」の行の右端の「＋気になる」（spec §4、T6）。公開の旗（MY_DASHBOARD_PUBLIC）が立ち、ja のページの時だけ出す
 * （/my は ja だけのページ）。今日のレースだけは呼び手が絞る。右端へ寄せる（行を足さないので、タブを押し下げない）
 */
export default function RacePinRow({ raceId }) {
  const { pathname } = useLocation();
  if (!MY_DASHBOARD_PUBLIC || parseLangFromPath(pathname).lng !== "ja") return null;
  return (
    <span className="race-pin-row">
      <RacePinButton raceId={raceId} />
    </span>
  );
}
