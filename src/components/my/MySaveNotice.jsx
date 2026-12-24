import { useState } from "react";
import { useTranslation } from "react-i18next";
import "./MySaveNotice.css";

// /my を初めて開いた人に1回、板の上に出す1行の案内（オーナー 2026-12-24「保存はこのブラウザの中だけ」）。
// X・LINE 等のアプリの中のブラウザで組んだ並び・☆・気になるは、普段の Safari・Chrome に残らない。UA では見分けない（アプリの中のブラウザの UA は Safari と同じ場合がある）。
// 閉じたことを端末に残す。boatai-user: はキャッシュの全削除（boatai:*）で消えない名前空間
const DISMISSED_KEY = "boatai-user:my-save-notice-dismissed";

// 読めないとき（プライベートの窓・保存の拒否）は「閉じていない」とみなし、案内を出す側に倒す
const readDismissed = () => {
  try {
    return window.localStorage.getItem(DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
};

export default function MySaveNotice() {
  const { t } = useTranslation();
  // 閉じた記録は最初の描画の前に同期で読む（後から消すと下の中身が動く）
  const [dismissed, setDismissed] = useState(readDismissed);
  if (dismissed) return null;
  const close = () => {
    try {
      window.localStorage.setItem(DISMISSED_KEY, "1");
    } catch {
      // 保存できなくても、この表示の間は閉じる（次の読み込みでまた出る）
    }
    setDismissed(true);
  };
  return (
    <div className="my-save-notice" data-testid="my-save-notice" role="note">
      <p className="my-save-notice__text">{t("myBoard.saveNotice.text")}</p>
      <button type="button" className="my-save-notice__close" onClick={close} aria-label={t("myBoard.saveNotice.close")}>
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}
