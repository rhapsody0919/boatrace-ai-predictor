import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import Toast, { useToast } from "../Toast.jsx";
import { useHydrated } from "../../hooks/useHydrated.js";
import { useIndicatorLayout, writeLayout } from "../../hooks/useIndicatorLayout.js";
import { MY_CATALOG, MY_SCENE, isPinned, togglePinItems } from "../../pure/myParts.js";
import { trackEvent, trackMyEffect } from "../../utils/analytics.js";
import "./RacePinButton.css";

const TOAST_MS = 6000;
const LOCKED = new Set(["newer", "broken"]);

/**
 * レース詳細のタブの上の「＋気になる」（spec §4・screens §4、今日のレースだけ）。押すと気になるレース（race.pins）に足す・外す。
 * 新しい版・壊れた保存では上書きせず「/my を開いて直す」と知らせる。レース詳細へは RaceDetailHeading の戻るの行（公開の旗・ja・今日のレースで出す）が差し込む
 */
export default function RacePinButton({ raceId }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { status, items } = useIndicatorLayout(MY_SCENE, MY_CATALOG);
  const { toast, showToast, hide, hold, release } = useToast();
  // 知らせは body へ出すので、サーバーと hydrate の1回目では描かない
  const hydrated = useHydrated();
  const pinned = isPinned(items, raceId);
  const openMy = { label: t("myBoard.pin.openMy"), onClick: () => navigate("/my", { state: { myEntry: "race_page" } }) };

  const toggle = () => {
    if (LOCKED.has(status)) return showToast(t("myBoard.pin.locked"), "error", { duration: TOAST_MS, action: openMy });
    const result = writeLayout(MY_SCENE, MY_CATALOG, (raw, today) => togglePinItems(raw, raceId, today));
    if (result === "added") {
      trackEvent("my_pin_add", { my_entry: "race_page" });
      trackMyEffect("add");
      return showToast(t("myBoard.pin.added"), "success", { duration: TOAST_MS, action: openMy });
    }
    const key = { removed: "removed", limit: "limit", storage_full: "storageFull" }[result] ?? "saveFailed";
    showToast(t(`myBoard.pin.${key}`), result === "removed" ? "success" : "error", { duration: TOAST_MS });
  };

  return (
    <>
      <button type="button" className={`race-pin-button${pinned ? " race-pin-button--on" : ""}`} aria-pressed={pinned} onClick={toggle}>
        {t(pinned ? "myBoard.pin.on" : "myBoard.pin.off")}
      </button>
      {hydrated && createPortal(<Toast {...toast} onClose={hide} onHold={hold} onRelease={release} />, document.body)}
    </>
  );
}
