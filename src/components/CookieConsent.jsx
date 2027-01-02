import { useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  getCookieConsent,
  setCookieConsent,
  initGA,
  initAdSense,
  trackPageView,
} from "../utils/analytics";
import { useRootClass } from "../hooks/useRootClass";
import { useHydrated } from "../hooks/useHydrated";
import "./CookieConsent.css";

export default function CookieConsent() {
  const { t } = useTranslation();
  // 同意は端末ごとなので、サーバーの描画と hydrate の1回目は出さない
  const hydrated = useHydrated();
  const [visible, setVisible] = useState(
    () => typeof localStorage !== "undefined" && getCookieConsent() === null,
  );
  const shown = hydrated && visible;
  // 出ている間は、意見の箱の入口を隠す（SiteFeedback.css の body.site-fb-cookie-shown・Footer.css の
  // body.site-footer-cookie-shown。クラス名は読む CSS ごとに分ける: verify-css-class-collisions）
  useRootClass("body", "site-fb-cookie-shown", shown);
  useRootClass("body", "site-footer-cookie-shown", shown);

  if (!shown) return null;

  const handleAccept = () => {
    setCookieConsent("accepted");
    initGA();
    // 同意前に表示したページは gtag が無く送れていないため、ここで1回送る
    trackPageView(`${window.location.pathname}${window.location.search}`);
    initAdSense();
    setVisible(false);
  };

  const handleReject = () => {
    setCookieConsent("rejected");
    setVisible(false);
  };

  // プライバシーポリシーは ja 専用（TRANSLATED_PATHS 未登録）のため、どの言語でも
  // プレフィックス無しの /privacy を指す。/en/privacy は LocalizedLayout が
  // /privacy へ location.replace するので、その往復を避けて直接リンクする
  // #root の最初の子にならないよう body の末尾へ出す（position: fixed なので見た目は変わらない）
  return createPortal(
    <div className="cookie-consent">
      <div className="cookie-consent__inner">
        <p className="cookie-consent__text">
          {t("cookieConsent.textBeforeLink")}
          <Link to="/privacy" hrefLang="ja" className="cookie-consent__link">
            {t("cookieConsent.privacyLink")}
          </Link>
          {t("cookieConsent.textAfterLink")}
        </p>
        <div className="cookie-consent__actions">
          <button className="cookie-consent__accept" onClick={handleAccept}>
            {t("cookieConsent.accept")}
          </button>
          <button className="cookie-consent__reject" onClick={handleReject}>
            {t("cookieConsent.reject")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
