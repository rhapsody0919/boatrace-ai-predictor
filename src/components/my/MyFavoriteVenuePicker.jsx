import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useFavorites } from "../../hooks/useFavorites";
import { trackEvent } from "../../utils/analytics";
import { ALL_VENUE_CODES } from "../../constants";
import "./MyFavoriteVenuePicker.css";

/**
 * その場で☆を付け外しする24会場の札（今日開催の会場を先）。☆0のときは部品の中身そのもの、☆があるときは「＋ 会場を選ぶ」で開く（MyFavoriteVenueMore）。
 * 押すと useFavorites にその場で保存され（決定なし。☆は選手・会場のページと同じ「押せば付き、もう一度で外れる」。オーナー 2026-12-23）、部品は今日の開催の行に切り替わる。
 * openCodes は並べ替えだけに使う補助。取れなかったときも札は全会場そのまま出す（失敗は呼び手の取りが console に出している）
 */
export default function MyFavoriteVenuePicker({ openCodes = [] }) {
  const { t } = useTranslation();
  const { venues: favCodes, toggleVenue } = useFavorites();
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
    trackEvent("my_part_click", { part_type: "my.favoriteVenuesToday", action: favCodes.includes(code) ? "unstar_venue" : "star_venue" });
  };
  const tile = (code) => {
    const on = favCodes.includes(code);
    const name = t(`venues.${code}`);
    return (
      <button key={code} type="button" className={`my-fav-picker__tile${on ? " my-fav-picker__tile--on" : ""}`} data-testid="fav-venue-pick"
        aria-pressed={on} aria-label={on ? t("favorites.star.ariaRemove", { name }) : t("myBoard.favPicker.add", { venue: name })} onClick={() => add(code)}>
        <span className="my-fav-picker__star" aria-hidden="true">{on ? "★" : "☆"}</span>
        <span translate="no">{name}</span>
      </button>
    );
  };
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

/** ☆の会場があるとき: 部品の上の「＋ お気に入りに追加」。押すと24会場の札がその場で開き、☆を付け外しできる（＋パネルを開かない）。
 *  行（FavoriteVenueChips）より上に置く: ☆の付け外しで行が増減しても、押した札の位置がずれない（ファン評価 P2） */
export function MyFavoriteVenueMore({ openCodes = [] }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <div className="my-fav-picker__more">
      <button type="button" className="my-fav-picker__toggle" data-testid="fav-venue-more" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? `× ${t("myBoard.add.close")}` : `＋ ${t("favorites.star.add")}`}
      </button>
      {open && <MyFavoriteVenuePicker openCodes={openCodes} />}
    </div>
  );
}
