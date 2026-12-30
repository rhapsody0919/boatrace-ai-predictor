import { useSyncExternalStore } from "react";
import { localizePath, parseLangFromPath } from "../config/languages";
import { getLocaleError, setLocaleError, subscribeLocaleError } from "./withLocale";

// 訳が取れない時の一言。訳そのものが無いので、文は選んだ言語のものをここに持つ（ja は束の中にあり失敗しない）
const TEXT = {
  en: { message: "Couldn't load English.", retry: "Retry", close: "Close" },
  "zh-TW": { message: "無法載入中文。", retry: "重試", close: "關閉" },
  ko: { message: "한국어를 불러오지 못했습니다.", retry: "다시 시도", close: "닫기" },
};

const box = {
  position: "fixed",
  left: "12px",
  // 右の端の「ご意見」の札に重ねない
  right: "40px",
  bottom: "16px",
  maxWidth: "480px",
  margin: "0 auto",
  zIndex: 1003,
  display: "flex",
  alignItems: "center",
  gap: "8px",
  padding: "8px 12px",
  background: "var(--surface-card)",
  color: "var(--text-primary)",
  border: "1px solid var(--brand-accent-primary)",
  borderRadius: "var(--radius-md)",
  boxShadow: "var(--shadow-md)",
};
const button = {
  minHeight: "44px",
  minWidth: "44px",
  padding: "0 12px",
  font: "inherit",
  color: "inherit",
  background: "transparent",
  border: "1px solid var(--brand-accent-primary)",
  borderRadius: "var(--radius-md)",
  cursor: "pointer",
};

// 失敗した import はブラウザが覚えるので、再試行はその言語の URL を開き直す
const retry = (lng) => {
  const { pathname, search, hash } = window.location;
  window.location.assign(`${localizePath(parseLangFromPath(pathname).basePath, lng)}${search}${hash}`);
};

export default function LocaleLoadError() {
  const lng = useSyncExternalStore(subscribeLocaleError, getLocaleError);
  const text = TEXT[lng];
  if (!text) return null;
  return (
    <div className="locale-load-error" role="alert" lang={lng} style={box}>
      <span style={{ flex: 1 }}>{text.message}</span>
      <button type="button" style={button} onClick={() => retry(lng)}>
        {text.retry}
      </button>
      <button type="button" style={button} aria-label={text.close} onClick={() => setLocaleError(null)}>
        ×
      </button>
    </div>
  );
}
