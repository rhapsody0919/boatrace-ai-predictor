/**
 * 毎日の「どこを見るか」への近道の行（導線の点検 2026-12-01: 好調選手・モーター・会場の傾向・今日の結果が
 * 分析の20種の奥で、トップ・/today から3手以上かかっていた）。トップの /today の導線の直下と /today に置く。
 * 行き先は既存の URL（分析は ?tab=、結果は /races/日付）だけで、新しいページを作らない。
 * 高さを固定して読み込みでずれない（CLS）。/today・/races/日付が ja 専用なので、置く側が ja のときだけ出す。
 */
import { Link } from "react-router-dom";
import { getTodayJST } from "../../utils/dateUtils";
import "./DailyShortcuts.css";

// i18n-allow-start: ja のときだけ出す行（遷移先の /races/日付 が ja 専用、/today も ja 専用）
const shortcutsOf = (today) => [
  { to: "/winning-technique?tab=formranking", label: "🔥 好調選手" },
  { to: "/winning-technique?tab=motorranking", label: "🏁 モーター" },
  { to: "/winning-technique?tab=venueranking", label: "🏟️ 会場の傾向" },
  { to: `/races/${today}`, label: "📅 今日の結果" },
];

export default function DailyShortcuts() {
  return (
    <nav className="daily-shortcuts" aria-label="今日の近道">
      {shortcutsOf(getTodayJST()).map((s) => (
        <Link key={s.to} to={s.to} className="daily-shortcuts__item">
          {s.label}
        </Link>
      ))}
    </nav>
  );
}
// i18n-allow-end
