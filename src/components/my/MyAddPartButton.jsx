import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import Toast, { useToast } from "../Toast.jsx";
import { MY_DASHBOARD_PUBLIC } from "../../config/featureFlags";
import { parseLangFromPath } from "../../config/languages.js";
import { useFavorites } from "../../hooks/useFavorites.js";
import { useIndicatorLayout, writeLayout } from "../../hooks/useIndicatorLayout.js";
import { RACER_LIMIT } from "../../pure/favorites.js";
import { MY_CATALOG, MY_SCENE, hasSubjectItem, toggleSubjectItems } from "../../pure/myParts.js";
import { trackEvent, trackMyEffect } from "../../utils/analytics.js";
import "./RacePinButton.css";

const TOAST_MS = 6000;
const LOCKED = new Set(["newer", "broken"]);

/**
 * 選手ページ・会場ページの節の見出しの「＋マイボードに足す」（spec §4・screens §4、T5b）。
 * card は racer.courseStats（params.racerId）か venue.courseFirstRate（params.venueCode）。押すと足す・もう一度押すと外す。
 * 足す時は☆も付ける。☆が上限なら足さずに知らせ、☆を付けた後にマイボードが書けなければ☆を戻す。
 * 新しい版・壊れた保存では上書きせず「/my を開いて直す」と知らせる。見た目は「＋気になる」と同じ（RacePinButton.css）。
 * /my は ja だけのページなので ja だけに出し、公開（MY_DASHBOARD_PUBLIC、T6）まで出さない
 */
export default function MyAddPartButton({ card, params, entry }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { status, items } = useIndicatorLayout(MY_SCENE, MY_CATALOG);
  const favorites = useFavorites();
  const { toast, showToast, hide, hold, release } = useToast();
  if (!MY_DASHBOARD_PUBLIC || parseLangFromPath(pathname).lng !== "ja") return null;

  const item = { card, params };
  const isRacer = card === "racer.courseStats";
  const starred = isRacer ? favorites.isRacerFavorite(params.racerId) : favorites.isVenueFavorite(params.venueCode);
  const toggleStar = () => (isRacer ? favorites.toggleRacer(params.racerId) : favorites.toggleVenue(params.venueCode));
  const on = hasSubjectItem(items, item);
  const openMy = { label: t("myBoard.pin.openMy"), onClick: () => navigate("/my", { state: { myEntry: entry } }) };
  const fail = (key) => showToast(t(key, { max: RACER_LIMIT }), "error", { duration: TOAST_MS });
  const write = () => writeLayout(MY_SCENE, MY_CATALOG, (raw, today) => toggleSubjectItems(raw, item, today));

  const toggle = () => {
    if (LOCKED.has(status)) return showToast(t("myBoard.pin.locked"), "error", { duration: TOAST_MS, action: openMy });
    if (on) {
      const result = write();
      if (result === "removed") return showToast(t("myBoard.addButton.removed"), "success", { duration: TOAST_MS });
      return fail(result === "storage_full" ? "myBoard.pin.storageFull" : "myBoard.pin.saveFailed");
    }
    // ☆を先に付ける（上限なら足さない）。マイボードが書けなければ、ここで付けた☆だけを戻す
    let starAdded = false;
    if (!starred) {
      const star = toggleStar();
      if (star === "limit") return fail("favorites.toast.racerLimit");
      if (star !== "added") return fail("myBoard.pin.saveFailed");
      starAdded = true;
    }
    const result = write();
    if (result === "added") {
      trackEvent("my_part_add", { part_type: card, my_entry: entry });
      trackMyEffect("add");
      return showToast(t("myBoard.addButton.added"), "success", { duration: TOAST_MS, action: openMy });
    }
    if (starAdded) toggleStar();
    if (result === "locked") return showToast(t("myBoard.pin.locked"), "error", { duration: TOAST_MS, action: openMy });
    const key = { limit: "myBoard.add.limit", storage_full: "myBoard.pin.storageFull" }[result] ?? "myBoard.pin.saveFailed";
    fail(key);
  };

  return (
    <>
      <button type="button" className={`race-pin-button my-add-part-button${on ? " race-pin-button--on" : ""}`}
        aria-pressed={on} onClick={toggle} data-testid="my-add-part-button">
        {t(on ? "myBoard.addButton.on" : "myBoard.addButton.off")}
      </button>
      {createPortal(<Toast {...toast} onClose={hide} onHold={hold} onRelease={release} />, document.body)}
    </>
  );
}
