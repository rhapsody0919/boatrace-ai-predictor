import { useState } from "react";
import { NavLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { MY_DASHBOARD_PUBLIC, MY_ARM_UNTIL } from "../../config/featureFlags";
import { MY_ARM_KEY, myBoardLinkVisible, parseMyArm } from "../../pure/myArm.js";
import { getDaysAgoJST } from "../../pure/jstDate.js";
import { useHydrated } from "../../hooks/useHydrated";

/** 保存した組を読む。読めない端末は組なし（出す方） */
function readMyArm() {
  try {
    return parseMyArm(localStorage.getItem(MY_ARM_KEY));
  } catch {
    return null;
  }
}

/**
 * ヘッダの「マイボード」の入口（docs/design/my-dashboard/spec.md §4・screens §4）。☰ の左に置く。
 * 絵＋字。/my を開いている間は NavLink の active で下線を付ける。480px 以下はロゴの名が2行に折れるので、
 * ヘッダには出さず ☰ の中の一番上に置く（inMenu。screens §4 の「収まらなければ☰ の中」）。出すかは読み込みの時に1回だけ決める
 * （出し分け my_arm の組は main.jsx の recordMyArm が先に保存している）
 */
export default function MyBoardLink({ currentLng, inMenu = false, onClose }) {
  const { t } = useTranslation();
  // 組は端末ごとなので、サーバーの描画と hydrate の1回目は出さない
  const hydrated = useHydrated();
  const [visible] = useState(() =>
    myBoardLinkVisible({ isPublic: MY_DASHBOARD_PUBLIC, lng: currentLng, arm: readMyArm(), today: getDaysAgoJST(0), until: MY_ARM_UNTIL }),
  );
  if (!hydrated || !visible) return null;
  const icon = (
    <span className="nav-btn-my__icon" aria-hidden="true">
      <i /><i /><i /><i />
    </span>
  );
  if (inMenu) {
    return (
      <NavLink to="/my" state={{ myEntry: "header" }} className="submenu-item nav-my-menu" onClick={onClose}>
        {icon} {t("nav.myBoard")}
      </NavLink>
    );
  }
  return (
    <NavLink to="/my" state={{ myEntry: "header" }} className="nav-btn nav-btn-primary nav-btn-my" aria-label={t("nav.myBoard")}>
      {icon}
      <span className="nav-btn-my__label">{t("nav.myBoard")}</span>
    </NavLink>
  );
}
