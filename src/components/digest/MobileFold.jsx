// i18n-allow-file: AI予想の節（ja だけ）の畳み
/**
 * トップのスマホ（1199px 以下）で、AI予想の節のカードの一覧を畳む（オーナー 2026-12-25、案A）。
 * 中身は閉じていても DOM に在る（hidden。取得もリンクも開く前から変わらない）。開閉の状態は useMobileFold。
 */
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useLocalizedPath } from "../../hooks/useLocalizedPath";
import BoatBadge from "../race/BoatBadge";

/** next: 閉じている間だけ見せる次の1件のレース（無ければ出さない） */
export default function MobileFold({ fold, name, label, next, children }) {
  const { t } = useTranslation();
  const localize = useLocalizedPath();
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
        <Link to={localize(`/race/${next.race_id}?tab=aiPrediction`)} className="outer-alert__next">
          <span>次は締切 <b>{next.start_time}</b></span>
          <span translate="no">{t(`venues.${next.venue_code}`)} {next.race_number}R</span>
          <span role="img" aria-label={`${next.boat}号艇`}><BoatBadge n={next.boat} size="sm" /></span>
          <span translate="no">{next.name}</span>
          {next.note && <span>{next.note}</span>}
        </Link>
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
