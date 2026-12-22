import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useFavorites } from "../../hooks/useFavorites";
import { trackEvent } from "../../utils/analytics";
import { ALL_VENUE_CODES } from "../../constants";
import "./MyFavoriteVenuePicker.css";

/**
 * ☆の会場が0のとき、その場で☆を付ける24会場の札（今日開催の会場を先）。
 * 押すと useFavorites に保存され、部品は今日の開催の行に切り替わる（/my の「お気に入り会場の今日」、オーナー 2026-12-22）。
 * openCodes は並べ替えだけに使う補助。取れなかったときも札は全会場そのまま出す（失敗は呼び手の取りが console に出している）
 */
export default function MyFavoriteVenuePicker({ openCodes = [] }) {
  const { t } = useTranslation();
  const { toggleVenue } = useFavorites();
  const [saveFailed, setSaveFailed] = useState(false);
  const open = ALL_VENUE_CODES.filter((code) => openCodes.includes(code));
  const others = ALL_VENUE_CODES.filter((code) => !openCodes.includes(code));
  const add = (code) => {
    const result = toggleVenue(code);
    if (result === "save_failed") {
      setSaveFailed(true);
      return;
    }
    setSaveFailed(false);
    trackEvent("my_part_click", { part_type: "my.favoriteVenuesToday", action: "star_venue" });
  };
  const tile = (code) => (
    <button key={code} type="button" className="my-fav-picker__tile" data-testid="fav-venue-pick"
      aria-label={t("myBoard.favPicker.add", { venue: t(`venues.${code}`) })} onClick={() => add(code)}>
      <span className="my-fav-picker__star" aria-hidden="true">☆</span>
      <span translate="no">{t(`venues.${code}`)}</span>
    </button>
  );
  return (
    <div className="my-fav-picker" data-testid="my-fav-picker">
      {open.length > 0 && <h4 className="my-fav-picker__group">{t("myBoard.favPicker.openGroup")}</h4>}
      {open.length > 0 && <div className="my-fav-picker__grid">{open.map((code) => tile(code))}</div>}
      {open.length > 0 && <h4 className="my-fav-picker__group">{t("myBoard.favPicker.otherGroup")}</h4>}
      <div className="my-fav-picker__grid">{others.map((code) => tile(code))}</div>
      {saveFailed && <p className="my-fav-picker__error" role="alert">{t("myBoard.favPicker.saveFailed")}</p>}
    </div>
  );
}
