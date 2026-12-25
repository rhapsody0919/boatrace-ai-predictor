// i18n-allow-file: AI予想の節（ja だけ）の畳み
/**
 * トップのスマホ（1199px 以下）で、AI予想の節のカードの一覧を畳む（オーナー 2026-12-25、案A）。
 * 中身は閉じていても DOM に在る（hidden。取得もリンクも開く前から変わらない）。開閉の状態は useMobileFold。
 */
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";

/** next: 閉じている間だけ見せる次の1件（無ければ出さない） */
export default function MobileFold({ fold, name, label, next, children }) {
  const { t } = useTranslation();
  // 閉じると上の中身が消えてボタンが画面の上へ飛ぶので、押した位置に残るように送り直す
  const onClick = (e) => {
    const button = e.currentTarget;
    const before = button.getBoundingClientRect().top;
    flushSync(fold.toggle);
    if (fold.open) window.scrollBy({ top: button.getBoundingClientRect().top - before, behavior: "instant" });
  };
  return (
    <>
      {!fold.open && next && (
        <p className="outer-alert__lead">
          次は {next.start_time} <span translate="no">{t(`venues.${next.venue_code}`)} {next.race_number}R {next.boat}号艇 {next.name}</span>
        </p>
      )}
      <div id={fold.id} hidden={!fold.open}>{children}</div>
      {fold.on && (
        <button type="button" className="outer-alert__toggle" aria-expanded={fold.open} aria-controls={fold.id} aria-label={`${name}: ${fold.open ? "閉じる" : label}`} onClick={onClick}>
          {fold.open ? "閉じる ▲" : `${label} ▼`}
        </button>
      )}
    </>
  );
}
