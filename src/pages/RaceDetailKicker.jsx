import TermHintButton from "../components/race/TermHintButton.jsx";

/**
 * レース詳細の見出しの上の1行（格の札と節の名）。RaceDetailView.jsx から字のまま移した（実質の行の線 400 を割るため）
 */
export default function RaceKicker({ gradeConfig, seriesTitle }) {
  return gradeConfig || seriesTitle ? (
    <p className="race-detail-kicker">
      {gradeConfig && (
        // 札と「グレードとは」の「?」を1つの塊にし、「?」が節タイトルの説明に見えないようにする
        // （「?」の無かった7語、オーナー 2026-12-03。ファン評価 P2）
        <span className="race-detail-grade-group">
          <span
            className="race-detail-grade"
            style={{ backgroundColor: gradeConfig.color }}
            translate="no"
          >
            {gradeConfig.label}
          </span>
          <TermHintButton termKey="raceGrade" />
        </span>
      )}
      {seriesTitle && (
        <span
          className="race-detail-kicker__title"
          title={seriesTitle}
          translate="no"
        >
          {seriesTitle}
        </span>
      )}
    </p>
  ) : null;
}
