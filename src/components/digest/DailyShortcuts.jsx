/**
 * 毎日の「どこを見るか」への近道の行（導線の点検 2026-12-01: 勝率の変化・モーター・今日の会場成績・今日の結果が
 * 分析の20種の奥で、トップ・/today から3手以上かかっていた）。トップの締切が近いレースの直下と /today に置く。
 * 行き先は既存の URL（分析は ?tab=、結果は /races/日付）だけで、新しいページを作らない。
 * 高さを固定して読み込みでずれない（CLS）。/today・/races/日付が ja 専用なので、置く側が ja のときだけ出す。
 */
import { Link } from "react-router-dom";
import { getTodayJST } from "../../utils/dateUtils";
import { useHydrated } from "../../hooks/useHydrated.js";
import "./DailyShortcuts.css";

// i18n-allow-start: ja のときだけ出す行（遷移先の /races/日付 が ja 専用、/today も ja 専用）
const shortcutsOf = (today) => [
  { to: "/winning-technique?tab=formranking", label: "📈 勝率の変化" },
  { to: "/winning-technique?tab=motorranking", label: "🏁 モーター" },
  { to: "/winning-technique?tab=venueranking", label: "🏟️ 今日の会場成績" },
  // 結果の表（DateResultsList の見出し）へ直接着く。最初の画面は24会場の格子で、表は1画面以上下にあった
  // サーバーと hydrate の1回目は今日を決められないので、日付の一覧へ向ける（リンクは HTML に残す）
  { to: today ? `/races/${today}#date-results-title` : "/races", label: "📅 今日の結果" },
];

export default function DailyShortcuts() {
  const hydrated = useHydrated();
  return (
    <nav className="daily-shortcuts" aria-label="今日の近道">
      {shortcutsOf(hydrated ? getTodayJST() : null).map((s) => (
        <Link
          key={s.label}
          to={s.to}
          className="daily-shortcuts__item"
          // アプリはページを移っても位置を先頭へ戻さない。長いトップの途中から押すと、行き先の途中（注意事項等）に
          // 着いていた（ファン評価1周目 P1）。近道は行き先の頭を見せたいので、移った後に先頭へ戻す。
          // 押した時点で戻すと、ブラウザが元のページの位置を0として覚え、戻るでトップの頭に戻された（2周目）
          // 行き先の中の位置（#…）へ着く物は、行き先のページが合わせる
          onClick={() => {
            if (!s.to.includes("#")) setTimeout(() => window.scrollTo({ top: 0 }), 0);
          }}
        >
          {s.label}
        </Link>
      ))}
    </nav>
  );
}
// i18n-allow-end
